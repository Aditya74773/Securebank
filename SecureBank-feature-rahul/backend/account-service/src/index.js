'use strict';

require('dotenv').config();

const crypto = require('crypto');
const {
  createServiceApp,
  attachErrorHandlers,
  startServer,
  createPool,
  createRedisClient,
  requireAuth,
  requireRole,
  requireInternalOrAuth,
  recordAudit,
} = require('@securebank/shared');

const PORT = Number(process.env.PORT || 3002);

function generateAccountNumber() {
  const digits = crypto.randomInt(1000000000, 9999999999);
  return `SB${digits}`;
}

function mapAccount(row) {
  return {
    id: row.id,
    userId: row.user_id,
    accountNumber: row.account_number,
    accountType: row.account_type,
    balance: Number(row.balance),
    currency: row.currency,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function createAccountApp({ pool, redis } = {}) {
  const dbPool = pool || createPool();
  const { app, logger } = createServiceApp({
    serviceName: 'account-service',
    pool: dbPool,
    redis,
  });
  const redisClient = redis !== undefined ? redis : createRedisClient(logger);

  async function invalidateUserCache(userId) {
    if (redisClient && redisClient.isOpen) {
      try {
        await redisClient.del(`accounts:user:${userId}`);
      } catch (_) {
        // Non-fatal cache invalidation error
      }
    }
  }

  app.get('/accounts', requireAuth, async (req, res, next) => {
    try {
      const targetUserId = req.user.role === 'admin' && req.query.userId
        ? String(req.query.userId)
        : req.user.id;

      if (req.user.role === 'admin' && !req.query.userId) {
        const result = await dbPool.query(
          `SELECT a.*, u.email AS owner_email, u.full_name AS owner_name
           FROM accounts a
           JOIN users u ON u.id = a.user_id
           ORDER BY a.created_at DESC`
        );
        return res.status(200).json({
          accounts: result.rows.map((r) => ({
            ...mapAccount(r),
            ownerEmail: r.owner_email,
            ownerName: r.owner_name,
          })),
        });
      }

      const cacheKey = `accounts:user:${targetUserId}`;
      if (redisClient && redisClient.isOpen) {
        try {
          const cached = await redisClient.get(cacheKey);
          if (cached) {
            return res.status(200).json({ accounts: JSON.parse(cached), cached: true });
          }
        } catch (_) {
          // Ignore cache miss/error
        }
      }

      const result = await dbPool.query(
        'SELECT * FROM accounts WHERE user_id = $1 ORDER BY created_at DESC',
        [targetUserId]
      );
      const accounts = result.rows.map(mapAccount);

      if (redisClient && redisClient.isOpen) {
        try {
          await redisClient.setEx(cacheKey, 20, JSON.stringify(accounts));
        } catch (_) {
          // Ignore cache write error
        }
      }

      return res.status(200).json({ accounts });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/accounts', requireAuth, async (req, res, next) => {
    try {
      const accountType = String(req.body?.accountType || req.body?.account_type || 'checking').toLowerCase();
      const currency = String(req.body?.currency || 'USD').toUpperCase();
      const initialDeposit = Number(req.body?.initialDeposit ?? 0);
      const targetUserId = req.user.role === 'admin' && req.body?.userId
        ? String(req.body.userId)
        : req.user.id;

      if (!['checking', 'savings'].includes(accountType)) {
        return res.status(400).json({ error: 'validation_error', message: 'accountType must be checking or savings' });
      }
      if (!Number.isFinite(initialDeposit) || initialDeposit < 0 || initialDeposit > 1000000) {
        return res.status(400).json({ error: 'validation_error', message: 'initialDeposit must be between 0 and 1,000,000' });
      }
      if (!/^[A-Z]{3}$/.test(currency)) {
        return res.status(400).json({ error: 'validation_error', message: 'currency must be a 3-letter ISO code' });
      }

      const accountNumber = generateAccountNumber();
      const inserted = await dbPool.query(
        `INSERT INTO accounts (user_id, account_number, account_type, balance, currency, status)
         VALUES ($1, $2, $3, $4, $5, 'active')
         RETURNING *`,
        [targetUserId, accountNumber, accountType, initialDeposit.toFixed(2), currency]
      );

      const account = mapAccount(inserted.rows[0]);
      await invalidateUserCache(targetUserId);

      await recordAudit(dbPool, {
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'ACCOUNT_CREATED',
        resourceType: 'account',
        resourceId: account.id,
        metadata: { accountNumber: account.accountNumber, accountType, initialDeposit },
        ipAddress: req.ip,
      });

      return res.status(201).json({ account });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/accounts/lookup/:accountNumber', requireInternalOrAuth, async (req, res, next) => {
    try {
      const result = await dbPool.query(
        'SELECT id, user_id, account_number, account_type, currency, status FROM accounts WHERE account_number = $1',
        [req.params.accountNumber]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'account_not_found' });
      }
      const row = result.rows[0];
      return res.status(200).json({
        account: {
          id: row.id,
          userId: row.user_id,
          accountNumber: row.account_number,
          accountType: row.account_type,
          currency: row.currency,
          status: row.status,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/accounts/:id', requireInternalOrAuth, async (req, res, next) => {
    try {
      const idOrNum = req.params.id;
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrNum);
      const result = await dbPool.query(
        isUuid
          ? 'SELECT * FROM accounts WHERE id = $1'
          : 'SELECT * FROM accounts WHERE account_number = $1',
        [idOrNum]
      );

      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'account_not_found' });
      }
      const account = mapAccount(result.rows[0]);
      if (!req.isInternal && req.user.role !== 'admin' && account.userId !== req.user.id) {
        return res.status(403).json({ error: 'forbidden', message: 'Cannot access another user account' });
      }
      return res.status(200).json({ account });
    } catch (err) {
      return next(err);
    }
  });

  app.patch('/accounts/:id/status', requireAuth, requireRole('admin'), async (req, res, next) => {
    try {
      const status = String(req.body?.status || '').toLowerCase();
      if (!['active', 'frozen', 'closed'].includes(status)) {
        return res.status(400).json({ error: 'validation_error', message: 'status must be active, frozen, or closed' });
      }

      const updated = await dbPool.query(
        `UPDATE accounts
         SET status = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING *`,
        [status, req.params.id]
      );
      if (updated.rows.length === 0) {
        return res.status(404).json({ error: 'account_not_found' });
      }

      const account = mapAccount(updated.rows[0]);
      await invalidateUserCache(account.userId);

      await recordAudit(dbPool, {
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'ACCOUNT_STATUS_UPDATED',
        resourceType: 'account',
        resourceId: account.id,
        metadata: { status },
        ipAddress: req.ip,
      });

      return res.status(200).json({ account });
    } catch (err) {
      return next(err);
    }
  });

  attachErrorHandlers(app, logger);
  return { app, logger, pool: dbPool, redis: redisClient };
}

if (require.main === module) {
  const { app, logger, pool, redis } = createAccountApp();
  startServer(app, PORT, logger, async () => {
    if (redis && redis.isOpen) await redis.quit();
    await pool.end();
  });
}

module.exports = { createAccountApp };
