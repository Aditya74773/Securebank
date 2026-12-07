'use strict';

require('dotenv').config();

const {
  createServiceApp,
  attachErrorHandlers,
  startServer,
  createPool,
  requireAuth,
  requireRole,
  requireInternalOrAuth,
  recordAudit,
} = require('@securebank/shared');

const PORT = Number(process.env.PORT || 3005);

function scoreRisk({ amount, recentCount = 0, type = 'transfer' }) {
  let riskScore = 5;
  const reasons = [];

  if (amount >= 10000) {
    riskScore += 65;
    reasons.push('very_high_amount_ge_10000');
  } else if (amount >= 5000) {
    riskScore += 45;
    reasons.push('high_amount_ge_5000');
  } else if (amount >= 2000) {
    riskScore += 20;
    reasons.push('elevated_amount_ge_2000');
  }

  if (recentCount >= 5) {
    riskScore += 35;
    reasons.push('high_velocity_5m');
  } else if (recentCount >= 3) {
    riskScore += 20;
    reasons.push('moderate_velocity_5m');
  }

  if (amount >= 1000 && amount % 1000 === 0) {
    riskScore += 10;
    reasons.push('round_large_amount');
  }

  if (type === 'payment' && amount >= 3000) {
    riskScore += 15;
    reasons.push('high_value_payment');
  }

  riskScore = Math.min(100, riskScore);
  const decision = riskScore >= 80 ? 'block' : riskScore >= 50 ? 'flag' : 'allow';
  return { riskScore, decision, reasons };
}

function createFraudApp({ pool } = {}) {
  const dbPool = pool || createPool();
  const { app, logger } = createServiceApp({
    serviceName: 'fraud-detection-service',
    pool: dbPool,
  });

  app.post('/fraud/evaluate', requireInternalOrAuth, async (req, res, next) => {
    try {
      const userId = req.body?.userId || req.user?.id;
      const accountId = req.body?.accountId || null;
      const amount = Number(req.body?.amount || 0);
      const type = String(req.body?.type || 'transfer');

      if (!userId || !Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ error: 'validation_error', message: 'userId and positive amount are required' });
      }

      const velocityRes = await dbPool.query(
        `SELECT (
           (SELECT COUNT(*) FROM transactions WHERE initiated_by = $1 AND created_at > NOW() - INTERVAL '5 minutes') +
           (SELECT COUNT(*) FROM payments WHERE user_id = $1 AND created_at > NOW() - INTERVAL '5 minutes')
         )::int AS recent_count`,
        [userId]
      );
      const recentCount = velocityRes.rows[0]?.recent_count || 0;

      const evaluation = scoreRisk({ amount, recentCount, type });
      let alertId = null;

      if (evaluation.decision === 'flag' || evaluation.decision === 'block') {
        const alertStatus = evaluation.decision === 'block' ? 'blocked' : 'open';
        const alertRes = await dbPool.query(
          `INSERT INTO fraud_alerts (user_id, account_id, amount, risk_score, reasons, status)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6)
           RETURNING id`,
          [userId, accountId, amount.toFixed(2), evaluation.riskScore, JSON.stringify(evaluation.reasons), alertStatus]
        );
        alertId = alertRes.rows[0].id;
      }

      return res.status(200).json({
        ...evaluation,
        recentCount,
        alertId,
      });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/fraud/alerts', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const statusFilter = req.query.status ? String(req.query.status) : null;
      const result = await dbPool.query(
        `SELECT f.*, u.email AS user_email, u.full_name AS user_name, a.account_number
         FROM fraud_alerts f
         JOIN users u ON u.id = f.user_id
         LEFT JOIN accounts a ON a.id = f.account_id
         WHERE ($1::text IS NULL OR f.status = $1)
         ORDER BY f.created_at DESC
         LIMIT 100`,
        [statusFilter]
      );

      return res.status(200).json({
        alerts: result.rows.map((r) => ({
          id: r.id,
          transactionId: r.transaction_id,
          paymentId: r.payment_id,
          userId: r.user_id,
          userEmail: r.user_email,
          userName: r.user_name,
          accountId: r.account_id,
          accountNumber: r.account_number,
          amount: Number(r.amount),
          riskScore: r.risk_score,
          reasons: r.reasons,
          status: r.status,
          reviewedBy: r.reviewed_by,
          createdAt: r.created_at,
          reviewedAt: r.reviewed_at,
        })),
      });
    } catch (err) {
      return next(err);
    }
  });

  app.patch('/fraud/alerts/:id', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const status = String(req.body?.status || '').toLowerCase();
      if (!['approved', 'blocked'].includes(status)) {
        return res.status(400).json({ error: 'validation_error', message: 'status must be approved or blocked' });
      }

      const updated = await dbPool.query(
        `UPDATE fraud_alerts
         SET status = $1, reviewed_by = $2, reviewed_at = NOW()
         WHERE id = $3
         RETURNING *`,
        [status, req.user.id, req.params.id]
      );
      if (updated.rows.length === 0) {
        return res.status(404).json({ error: 'alert_not_found' });
      }
      const alert = updated.rows[0];

      const linkedStatus = status === 'approved' ? 'completed' : 'blocked';
      if (alert.transaction_id) {
        await dbPool.query(
          "UPDATE transactions SET status = $1 WHERE id = $2 AND status = 'flagged'",
          [linkedStatus, alert.transaction_id]
        );
      }
      if (alert.payment_id) {
        await dbPool.query(
          "UPDATE payments SET status = $1 WHERE id = $2 AND status = 'flagged'",
          [linkedStatus, alert.payment_id]
        );
      }

      await recordAudit(dbPool, {
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'FRAUD_ALERT_REVIEWED',
        resourceType: 'fraud_alert',
        resourceId: alert.id,
        metadata: { decision: status },
        ipAddress: req.ip,
      });

      return res.status(200).json({ alert });
    } catch (err) {
      return next(err);
    }
  });

  attachErrorHandlers(app, logger);
  return { app, logger, pool: dbPool };
}

if (require.main === module) {
  const { app, logger, pool } = createFraudApp();
  startServer(app, PORT, logger, () => pool.end());
}

module.exports = { createFraudApp, scoreRisk };
