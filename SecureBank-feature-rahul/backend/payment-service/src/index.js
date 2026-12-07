'use strict';

require('dotenv').config();

const crypto = require('crypto');
const {
  createServiceApp,
  attachErrorHandlers,
  startServer,
  createPool,
  createRedisClient,
  withTransaction,
  requireAuth,
  recordAudit,
  callService,
} = require('@securebank/shared');

const PORT = Number(process.env.PORT || 3004);
const FRAUD_SERVICE_URL = process.env.FRAUD_SERVICE_URL || 'http://fraud-detection-service:3005';
const NOTIFICATION_SERVICE_URL = process.env.NOTIFICATION_SERVICE_URL || 'http://notification-service:3006';

function mapPayment(row) {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    accountId: row.account_id,
    accountNumber: row.account_number || null,
    userId: row.user_id,
    billerName: row.biller_name,
    billerReference: row.biller_reference,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    fraudStatus: row.fraud_status,
    createdAt: row.created_at,
  };
}

function createPaymentApp({ pool, redis, fraudFn, notifyFn } = {}) {
  const dbPool = pool || createPool();
  const { app, logger } = createServiceApp({
    serviceName: 'payment-service',
    pool: dbPool,
    redis,
  });
  const redisClient = redis !== undefined ? redis : createRedisClient(logger);

  const evaluateFraud = fraudFn || (async (payload, requestId) => {
    try {
      const resp = await callService(FRAUD_SERVICE_URL, '/fraud/evaluate', {
        method: 'POST',
        body: payload,
        requestId,
        timeoutMs: 3000,
      });
      if (resp.ok && resp.data) return resp.data;
    } catch (err) {
      logger.warn('fraud_service_unavailable', { error: err.message });
    }
    return { riskScore: 0, decision: 'allow', reasons: [] };
  });

  const sendNotification = notifyFn || ((payload, requestId) =>
    callService(NOTIFICATION_SERVICE_URL, '/notifications/send', {
      method: 'POST',
      body: payload,
      requestId,
      timeoutMs: 2500,
    }).catch(() => null)
  );

  app.post('/payments', requireAuth, async (req, res, next) => {
    try {
      const accountRef = req.body?.accountId || req.body?.accountNumber;
      const billerName = String(req.body?.billerName || '').trim();
      const billerReference = String(req.body?.billerReference || '').trim();
      const rawAmount = Number(req.body?.amount);
      const amount = Number.isFinite(rawAmount) && rawAmount > 0 && rawAmount <= 1000000
        ? Math.round(rawAmount * 100) / 100
        : null;
      const idempotencyKey = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || crypto.randomUUID());

      if (!accountRef || !billerName || !billerReference || amount === null) {
        return res.status(400).json({
          error: 'validation_error',
          message: 'accountId/accountNumber, billerName, billerReference, and positive amount are required',
        });
      }

      const existing = await dbPool.query('SELECT * FROM payments WHERE idempotency_key = $1', [idempotencyKey]);
      if (existing.rows.length > 0) {
        return res.status(200).json({ payment: mapPayment(existing.rows[0]), deduplicated: true });
      }

      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(accountRef));
      const lookup = await dbPool.query(
        isUuid ? 'SELECT id, user_id, account_number FROM accounts WHERE id = $1' : 'SELECT id, user_id, account_number FROM accounts WHERE account_number = $1',
        [String(accountRef)]
      );
      if (lookup.rows.length === 0) {
        return res.status(404).json({ error: 'account_not_found' });
      }
      const targetAccount = lookup.rows[0];
      if (req.user.role !== 'admin' && targetAccount.user_id !== req.user.id) {
        return res.status(403).json({ error: 'forbidden', message: 'Cannot pay from another user account' });
      }

      const fraudResult = await evaluateFraud({
        userId: req.user.id,
        accountId: targetAccount.id,
        amount,
        type: 'payment',
        billerName,
      }, req.requestId);

      if (fraudResult.decision === 'block') {
        const blockedRes = await dbPool.query(
          `INSERT INTO payments (idempotency_key, account_id, user_id, biller_name, biller_reference, amount, status, fraud_status)
           VALUES ($1, $2, $3, $4, $5, $6, 'blocked', 'block')
           RETURNING *`,
          [idempotencyKey, targetAccount.id, req.user.id, billerName, billerReference, amount.toFixed(2)]
        );
        if (fraudResult.alertId) {
          await dbPool.query('UPDATE fraud_alerts SET payment_id = $1 WHERE id = $2', [blockedRes.rows[0].id, fraudResult.alertId]);
        }
        await recordAudit(dbPool, {
          actorId: req.user.id,
          actorRole: req.user.role,
          action: 'PAYMENT_BLOCKED_BY_FRAUD',
          resourceType: 'payment',
          resourceId: blockedRes.rows[0].id,
          metadata: { billerName, amount, riskScore: fraudResult.riskScore },
          ipAddress: req.ip,
        });
        return res.status(403).json({
          error: 'fraud_blocked',
          message: 'Payment blocked by fraud detection rules',
          fraud: fraudResult,
          payment: mapPayment(blockedRes.rows[0]),
        });
      }

      const paymentStatus = fraudResult.decision === 'flag' ? 'flagged' : 'completed';

      const outcome = await withTransaction(dbPool, async (client) => {
        const accRes = await client.query('SELECT * FROM accounts WHERE id = $1 FOR UPDATE', [targetAccount.id]);
        const account = accRes.rows[0];
        if (account.status !== 'active') {
          return { status: 400, body: { error: 'account_inactive', message: `Account is ${account.status}` } };
        }
        if (Number(account.balance) < amount) {
          return { status: 400, body: { error: 'insufficient_funds', message: 'Insufficient account balance' } };
        }

        await client.query(
          'UPDATE accounts SET balance = balance - $1, updated_at = NOW() WHERE id = $2',
          [amount.toFixed(2), account.id]
        );

        const payRes = await client.query(
          `INSERT INTO payments (idempotency_key, account_id, user_id, biller_name, biller_reference, amount, currency, status, fraud_status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING *`,
          [
            idempotencyKey,
            account.id,
            req.user.id,
            billerName,
            billerReference,
            amount.toFixed(2),
            account.currency,
            paymentStatus,
            fraudResult.decision || 'allow',
          ]
        );

        if (fraudResult.alertId) {
          await client.query('UPDATE fraud_alerts SET payment_id = $1 WHERE id = $2', [payRes.rows[0].id, fraudResult.alertId]);
        }

        return { status: 201, account, payment: mapPayment(payRes.rows[0]) };
      });

      if (outcome.body) return res.status(outcome.status).json(outcome.body);

      if (redisClient && redisClient.isOpen) {
        try {
          await redisClient.del(`accounts:user:${outcome.account.user_id}`);
        } catch (_) {
          // Non-fatal
        }
      }

      await recordAudit(dbPool, {
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'PAYMENT_PROCESSED',
        resourceType: 'payment',
        resourceId: outcome.payment.id,
        metadata: { billerName, billerReference, amount, status: paymentStatus },
        ipAddress: req.ip,
      });

      sendNotification({
        userId: outcome.account.user_id,
        channel: 'email',
        eventType: 'payment_processed',
        recipient: req.user.email,
        subject: `Payment to ${billerName}: $${amount.toFixed(2)}`,
        body: `Your payment of $${amount.toFixed(2)} to ${billerName} (Ref: ${billerReference}) is ${paymentStatus}.`,
      }, req.requestId);

      return res.status(201).json({ payment: outcome.payment, fraud: fraudResult });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/payments', requireAuth, async (req, res, next) => {
    try {
      const result = req.user.role === 'admin'
        ? await dbPool.query(
            `SELECT p.*, a.account_number
             FROM payments p
             JOIN accounts a ON a.id = p.account_id
             ORDER BY p.created_at DESC LIMIT 100`
          )
        : await dbPool.query(
            `SELECT p.*, a.account_number
             FROM payments p
             JOIN accounts a ON a.id = p.account_id
             WHERE p.user_id = $1
             ORDER BY p.created_at DESC LIMIT 100`,
            [req.user.id]
          );

      return res.status(200).json({ payments: result.rows.map(mapPayment) });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/payments/:id', requireAuth, async (req, res, next) => {
    try {
      const result = await dbPool.query(
        `SELECT p.*, a.account_number
         FROM payments p
         JOIN accounts a ON a.id = p.account_id
         WHERE p.id = $1`,
        [req.params.id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'payment_not_found' });
      }
      const payment = mapPayment(result.rows[0]);
      if (req.user.role !== 'admin' && payment.userId !== req.user.id) {
        return res.status(403).json({ error: 'forbidden' });
      }
      return res.status(200).json({ payment });
    } catch (err) {
      return next(err);
    }
  });

  attachErrorHandlers(app, logger);
  return { app, logger, pool: dbPool, redis: redisClient };
}

if (require.main === module) {
  const { app, logger, pool, redis } = createPaymentApp();
  startServer(app, PORT, logger, async () => {
    if (redis && redis.isOpen) await redis.quit();
    await pool.end();
  });
}

module.exports = { createPaymentApp };
