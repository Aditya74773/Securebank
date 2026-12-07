'use strict';

require('dotenv').config();

const {
  createServiceApp,
  attachErrorHandlers,
  startServer,
  createPool,
  requireAuth,
  requireRole,
  recordAudit,
} = require('@securebank/shared');

const PORT = Number(process.env.PORT || 3007);

function createAdminApp({ pool } = {}) {
  const dbPool = pool || createPool();
  const { app, logger } = createServiceApp({
    serviceName: 'admin-service',
    pool: dbPool,
  });

  app.use('/admin', requireAuth, requireRole('admin'));

  app.get('/admin/summary', async (req, res, next) => {
    try {
      const result = await dbPool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM users) AS users_count,
          (SELECT COUNT(*)::int FROM accounts) AS accounts_count,
          (SELECT COALESCE(SUM(balance), 0)::numeric(14,2) FROM accounts) AS total_balance,
          (SELECT COUNT(*)::int FROM transactions) AS transactions_count,
          (SELECT COUNT(*)::int FROM payments) AS payments_count,
          (SELECT COUNT(*)::int FROM fraud_alerts WHERE status = 'open') AS open_fraud_alerts
      `);
      const row = result.rows[0];
      return res.status(200).json({
        summary: {
          usersCount: row.users_count,
          accountsCount: row.accounts_count,
          totalBalance: Number(row.total_balance),
          transactionsCount: row.transactions_count,
          paymentsCount: row.payments_count,
          openFraudAlerts: row.open_fraud_alerts,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/admin/users', async (req, res, next) => {
    try {
      const result = await dbPool.query(
        `SELECT u.id, u.email, u.full_name, u.phone, u.role, u.is_active, u.created_at,
                COUNT(a.id)::int AS account_count,
                COALESCE(SUM(a.balance), 0)::numeric(14,2) AS total_balance
         FROM users u
         LEFT JOIN accounts a ON a.user_id = u.id
         GROUP BY u.id
         ORDER BY u.created_at DESC`
      );
      return res.status(200).json({
        users: result.rows.map((u) => ({
          id: u.id,
          email: u.email,
          fullName: u.full_name,
          phone: u.phone,
          role: u.role,
          isActive: u.is_active,
          accountCount: u.account_count,
          totalBalance: Number(u.total_balance),
          createdAt: u.created_at,
        })),
      });
    } catch (err) {
      return next(err);
    }
  });

  app.patch('/admin/users/:id', async (req, res, next) => {
    try {
      const { isActive, role } = req.body || {};
      if (req.params.id === req.user.id && isActive === false) {
        return res.status(400).json({ error: 'cannot_disable_self' });
      }
      if (role !== undefined && !['customer', 'admin'].includes(role)) {
        return res.status(400).json({ error: 'validation_error', message: 'Invalid role' });
      }

      const current = await dbPool.query('SELECT id, role, is_active FROM users WHERE id = $1', [req.params.id]);
      if (current.rows.length === 0) {
        return res.status(404).json({ error: 'user_not_found' });
      }

      const nextActive = typeof isActive === 'boolean' ? isActive : current.rows[0].is_active;
      const nextRole = role || current.rows[0].role;

      const updated = await dbPool.query(
        `UPDATE users SET is_active = $1, role = $2, updated_at = NOW()
         WHERE id = $3
         RETURNING id, email, full_name, role, is_active`,
        [nextActive, nextRole, req.params.id]
      );

      await recordAudit(dbPool, {
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'ADMIN_USER_UPDATED',
        resourceType: 'user',
        resourceId: req.params.id,
        metadata: { isActive: nextActive, role: nextRole },
        ipAddress: req.ip,
      });

      return res.status(200).json({ user: updated.rows[0] });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/admin/audit', async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit || 100), 1), 300);
      const result = await dbPool.query(
        `SELECT al.*, u.email AS actor_email
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.actor_id
         ORDER BY al.created_at DESC
         LIMIT $1`,
        [limit]
      );
      return res.status(200).json({
        auditLogs: result.rows.map((r) => ({
          id: r.id,
          actorId: r.actor_id,
          actorEmail: r.actor_email,
          actorRole: r.actor_role,
          action: r.action,
          resourceType: r.resource_type,
          resourceId: r.resource_id,
          metadata: r.metadata,
          ipAddress: r.ip_address,
          createdAt: r.created_at,
        })),
      });
    } catch (err) {
      return next(err);
    }
  });

  attachErrorHandlers(app, logger);
  return { app, logger, pool: dbPool };
}

if (require.main === module) {
  const { app, logger, pool } = createAdminApp();
  startServer(app, PORT, logger, () => pool.end());
}

module.exports = { createAdminApp };
