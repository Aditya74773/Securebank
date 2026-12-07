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

const PORT = Number(process.env.PORT || 3003);
const FRAUD_SERVICE_URL = process.env.FRAUD_SERVICE_URL || 'http://fraud-detection-service:3005';
const NOTIFICATION_SERVICE_URL = process.env.NOTIFICATION_SERVICE_URL || 'http://notification-service:3006';

function parseAmount(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num > 10000000) return null;
  return Math.round(num * 100) / 100;
}

function mapTransaction(row) {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    fromAccountId: row.from_account_id,
    toAccountId: row.to_account_id,
    fromAccountNumber: row.from_account_number || null,
    toAccountNumber: row.to_account_number || null,
    initiatedBy: row.initiated_by,
    type: row.type,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    description: row.description,
    fraudScore: Number(row.fraud_score || 0),
    createdAt: row.created_at,
  };
}

function createTransactionApp({ pool, redis, fraudFn, notifyFn } = {}) {
  const dbPool = pool || createPool();
  const { app, logger } = createServiceApp({
    serviceName: 'transaction-service',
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

  async function invalidateAccountsCache(userIds) {
    if (!redisClient || !redisClient.isOpen) return;
    for (const uid of new Set(userIds.filter(Boolean))) {
      try {
        await redisClient.del(`accounts:user:${uid}`);
      } catch (_) {
        // Ignore cache error
      }
    }
  }

  async function resolveAccountId(client, identifier) {
    const str = String(identifier || '').trim();
    if (!str) return null;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
    const res = await client.query(
      isUuid ? 'SELECT id FROM accounts WHERE id = $1' : 'SELECT id FROM accounts WHERE account_number = $1',
      [str]
    );
    return res.rows[0]?.id || null;
  }

  app.post('/transactions/deposit', requireAuth, async (req, res, next) => {
    try {
      const accountRef = req.body?.accountId || req.body?.accountNumber;
      const amount = parseAmount(req.body?.amount);
      const description = String(req.body?.description || 'Cash/ACH deposit').slice(0, 240);
      const idempotencyKey = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || crypto.randomUUID());

      if (!accountRef || amount === null) {
        return res.status(400).json({ error: 'validation_error', message: 'Valid accountId/accountNumber and positive amount required' });
      }

      const existing = await dbPool.query('SELECT * FROM transactions WHERE idempotency_key = $1', [idempotencyKey]);
      if (existing.rows.length > 0) {
        return res.status(200).json({ transaction: mapTransaction(existing.rows[0]), deduplicated: true });
      }

      const outcome = await withTransaction(dbPool, async (client) => {
        const accountId = await resolveAccountId(client, accountRef);
        if (!accountId) return { status: 404, body: { error: 'account_not_found' } };

        const accRes = await client.query('SELECT * FROM accounts WHERE id = $1 FOR UPDATE', [accountId]);
        const account = accRes.rows[0];
        if (req.user.role !== 'admin' && account.user_id !== req.user.id) {
          return { status: 403, body: { error: 'forbidden', message: 'Cannot deposit into another user account' } };
        }
        if (account.status !== 'active') {
          return { status: 400, body: { error: 'account_inactive', message: `Account is ${account.status}` } };
        }

        await client.query(
          'UPDATE accounts SET balance = balance + $1, updated_at = NOW() WHERE id = $2',
          [amount.toFixed(2), account.id]
        );

        const txRes = await client.query(
          `INSERT INTO transactions (idempotency_key, to_account_id, initiated_by, type, amount, currency, status, description, fraud_score)
           VALUES ($1, $2, $3, 'deposit', $4, $5, 'completed', $6, 0)
           RETURNING *`,
          [idempotencyKey, account.id, req.user.id, amount.toFixed(2), account.currency, description]
        );

        return { status: 201, account, transaction: mapTransaction(txRes.rows[0]) };
      });

      if (outcome.body) return res.status(outcome.status).json(outcome.body);

      await invalidateAccountsCache([outcome.account.user_id]);
      await recordAudit(dbPool, {
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'TRANSACTION_DEPOSIT',
        resourceType: 'transaction',
        resourceId: outcome.transaction.id,
        metadata: { accountId: outcome.account.id, amount },
        ipAddress: req.ip,
      });

      sendNotification({
        userId: outcome.account.user_id,
        channel: 'email',
        eventType: 'deposit_completed',
        recipient: req.user.email,
        subject: `Deposit of $${amount.toFixed(2)} received`,
        body: `Your deposit of $${amount.toFixed(2)} to account ${outcome.account.account_number} has been credited.`,
      }, req.requestId);

      return res.status(201).json({ transaction: outcome.transaction });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/transactions/withdraw', requireAuth, async (req, res, next) => {
    try {
      const accountRef = req.body?.accountId || req.body?.accountNumber;
      const amount = parseAmount(req.body?.amount);
      const description = String(req.body?.description || 'Account withdrawal').slice(0, 240);
      const idempotencyKey = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || crypto.randomUUID());

      if (!accountRef || amount === null) {
        return res.status(400).json({ error: 'validation_error', message: 'Valid accountId/accountNumber and positive amount required' });
      }

      const existing = await dbPool.query('SELECT * FROM transactions WHERE idempotency_key = $1', [idempotencyKey]);
      if (existing.rows.length > 0) {
        return res.status(200).json({ transaction: mapTransaction(existing.rows[0]), deduplicated: true });
      }

      const outcome = await withTransaction(dbPool, async (client) => {
        const accountId = await resolveAccountId(client, accountRef);
        if (!accountId) return { status: 404, body: { error: 'account_not_found' } };

        const accRes = await client.query('SELECT * FROM accounts WHERE id = $1 FOR UPDATE', [accountId]);
        const account = accRes.rows[0];
        if (req.user.role !== 'admin' && account.user_id !== req.user.id) {
          return { status: 403, body: { error: 'forbidden', message: 'Cannot withdraw from another user account' } };
        }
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

        const txRes = await client.query(
          `INSERT INTO transactions (idempotency_key, from_account_id, initiated_by, type, amount, currency, status, description, fraud_score)
           VALUES ($1, $2, $3, 'withdrawal', $4, $5, 'completed', $6, 0)
           RETURNING *`,
          [idempotencyKey, account.id, req.user.id, amount.toFixed(2), account.currency, description]
        );

        return { status: 201, account, transaction: mapTransaction(txRes.rows[0]) };
      });

      if (outcome.body) return res.status(outcome.status).json(outcome.body);

      await invalidateAccountsCache([outcome.account.user_id]);
      await recordAudit(dbPool, {
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'TRANSACTION_WITHDRAWAL',
        resourceType: 'transaction',
        resourceId: outcome.transaction.id,
        metadata: { accountId: outcome.account.id, amount },
        ipAddress: req.ip,
      });

      return res.status(201).json({ transaction: outcome.transaction });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/transactions/transfer', requireAuth, async (req, res, next) => {
    try {
      const fromRef = req.body?.fromAccountId || req.body?.fromAccountNumber;
      const toRef = req.body?.toAccountId || req.body?.toAccountNumber;
      const amount = parseAmount(req.body?.amount);
      const description = String(req.body?.description || 'Fund transfer').slice(0, 240);
      const idempotencyKey = String(req.headers['idempotency-key'] || req.body?.idempotencyKey || crypto.randomUUID());

      if (!fromRef || !toRef || amount === null) {
        return res.status(400).json({ error: 'validation_error', message: 'fromAccount, toAccount, and positive amount are required' });
      }

      const existing = await dbPool.query('SELECT * FROM transactions WHERE idempotency_key = $1', [idempotencyKey]);
      if (existing.rows.length > 0) {
        return res.status(200).json({ transaction: mapTransaction(existing.rows[0]), deduplicated: true });
      }

      const fromId = await resolveAccountId(dbPool, fromRef);
      const toId = await resolveAccountId(dbPool, toRef);
      if (!fromId || !toId) {
        return res.status(404).json({ error: 'account_not_found', message: 'Source or destination account not found' });
      }
      if (fromId === toId) {
        return res.status(400).json({ error: 'same_account', message: 'Source and destination accounts must differ' });
      }

      const fraudResult = await evaluateFraud({
        userId: req.user.id,
        accountId: fromId,
        targetAccountId: toId,
        amount,
        type: 'transfer',
      }, req.requestId);

      if (fraudResult.decision === 'block') {
        const blockedTx = await dbPool.query(
          `INSERT INTO transactions (idempotency_key, from_account_id, to_account_id, initiated_by, type, amount, status, description, fraud_score)
           VALUES ($1, $2, $3, $4, 'transfer', $5, 'blocked', $6, $7)
           RETURNING *`,
          [idempotencyKey, fromId, toId, req.user.id, amount.toFixed(2), description, fraudResult.riskScore || 90]
        );
        if (fraudResult.alertId) {
          await dbPool.query('UPDATE fraud_alerts SET transaction_id = $1 WHERE id = $2', [blockedTx.rows[0].id, fraudResult.alertId]);
        }
        await recordAudit(dbPool, {
          actorId: req.user.id,
          actorRole: req.user.role,
          action: 'TRANSFER_BLOCKED_BY_FRAUD',
          resourceType: 'transaction',
          resourceId: blockedTx.rows[0].id,
          metadata: { amount, riskScore: fraudResult.riskScore, reasons: fraudResult.reasons },
          ipAddress: req.ip,
        });
        sendNotification({
          userId: req.user.id,
          channel: 'email',
          eventType: 'fraud_blocked',
          recipient: req.user.email,
          subject: 'Security Alert: Transfer Blocked',
          body: `A transfer of $${amount.toFixed(2)} was blocked by SecureBank Fraud Protection.`,
        }, req.requestId);
        return res.status(403).json({
          error: 'fraud_blocked',
          message: 'Transfer blocked by fraud detection rules',
          fraud: fraudResult,
          transaction: mapTransaction(blockedTx.rows[0]),
        });
      }

      const txStatus = fraudResult.decision === 'flag' ? 'flagged' : 'completed';

      const outcome = await withTransaction(dbPool, async (client) => {
        const lockOrder = [fromId, toId].sort();
        const lockedRes = await client.query(
          'SELECT * FROM accounts WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE',
          [lockOrder]
        );
        const byId = new Map(lockedRes.rows.map((r) => [r.id, r]));
        const fromAcc = byId.get(fromId);
        const toAcc = byId.get(toId);

        if (!fromAcc || !toAcc) {
          return { status: 404, body: { error: 'account_not_found' } };
        }
        if (req.user.role !== 'admin' && fromAcc.user_id !== req.user.id) {
          return { status: 403, body: { error: 'forbidden', message: 'Cannot transfer from another user account' } };
        }
        if (fromAcc.status !== 'active' || toAcc.status !== 'active') {
          return { status: 400, body: { error: 'account_inactive', message: 'Both accounts must be active' } };
        }
        if (Number(fromAcc.balance) < amount) {
          return { status: 400, body: { error: 'insufficient_funds', message: 'Insufficient account balance' } };
        }

        await client.query(
          'UPDATE accounts SET balance = balance - $1, updated_at = NOW() WHERE id = $2',
          [amount.toFixed(2), fromAcc.id]
        );
        await client.query(
          'UPDATE accounts SET balance = balance + $1, updated_at = NOW() WHERE id = $2',
          [amount.toFixed(2), toAcc.id]
        );

        const txRes = await client.query(
          `INSERT INTO transactions (idempotency_key, from_account_id, to_account_id, initiated_by, type, amount, currency, status, description, fraud_score)
           VALUES ($1, $2, $3, $4, 'transfer', $5, $6, $7, $8, $9)
           RETURNING *`,
          [
            idempotencyKey,
            fromAcc.id,
            toAcc.id,
            req.user.id,
            amount.toFixed(2),
            fromAcc.currency,
            txStatus,
            description,
            fraudResult.riskScore || 0,
          ]
        );

        if (fraudResult.alertId) {
          await client.query('UPDATE fraud_alerts SET transaction_id = $1 WHERE id = $2', [txRes.rows[0].id, fraudResult.alertId]);
        }

        return { status: 201, fromAcc, toAcc, transaction: mapTransaction(txRes.rows[0]) };
      });

      if (outcome.body) return res.status(outcome.status).json(outcome.body);

      await invalidateAccountsCache([outcome.fromAcc.user_id, outcome.toAcc.user_id]);
      await recordAudit(dbPool, {
        actorId: req.user.id,
        actorRole: req.user.role,
        action: 'TRANSFER_EXECUTED',
        resourceType: 'transaction',
        resourceId: outcome.transaction.id,
        metadata: {
          fromAccount: outcome.fromAcc.account_number,
          toAccount: outcome.toAcc.account_number,
          amount,
          status: txStatus,
          fraudScore: fraudResult.riskScore || 0,
        },
        ipAddress: req.ip,
      });

      sendNotification({
        userId: outcome.fromAcc.user_id,
        channel: 'email',
        eventType: txStatus === 'flagged' ? 'transfer_flagged' : 'transfer_completed',
        recipient: req.user.email,
        subject: `Transfer of $${amount.toFixed(2)} ${txStatus}`,
        body: `Transfer from ${outcome.fromAcc.account_number} to ${outcome.toAcc.account_number} for $${amount.toFixed(2)} is ${txStatus}.`,
      }, req.requestId);

      return res.status(201).json({ transaction: outcome.transaction, fraud: fraudResult });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/transactions', requireAuth, async (req, res, next) => {
    try {
      const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 200);
      const accountId = req.query.accountId ? String(req.query.accountId) : null;

      let query;
      let params;
      if (req.user.role === 'admin' && !accountId) {
        query = `
          SELECT t.*, fa.account_number AS from_account_number, ta.account_number AS to_account_number
          FROM transactions t
          LEFT JOIN accounts fa ON fa.id = t.from_account_id
          LEFT JOIN accounts ta ON ta.id = t.to_account_id
          ORDER BY t.created_at DESC
          LIMIT $1`;
        params = [limit];
      } else {
        query = `
          SELECT t.*, fa.account_number AS from_account_number, ta.account_number AS to_account_number
          FROM transactions t
          LEFT JOIN accounts fa ON fa.id = t.from_account_id
          LEFT JOIN accounts ta ON ta.id = t.to_account_id
          WHERE ($1::boolean OR fa.user_id = $2 OR ta.user_id = $2 OR t.initiated_by = $2)
            AND ($3::uuid IS NULL OR t.from_account_id = $3 OR t.to_account_id = $3)
          ORDER BY t.created_at DESC
          LIMIT $4`;
        params = [req.user.role === 'admin', req.user.id, accountId, limit];
      }

      const result = await dbPool.query(query, params);
      return res.status(200).json({ transactions: result.rows.map(mapTransaction) });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/transactions/:id', requireAuth, async (req, res, next) => {
    try {
      const result = await dbPool.query(
        `SELECT t.*, fa.account_number AS from_account_number, fa.user_id AS from_user_id,
                ta.account_number AS to_account_number, ta.user_id AS to_user_id
         FROM transactions t
         LEFT JOIN accounts fa ON fa.id = t.from_account_id
         LEFT JOIN accounts ta ON ta.id = t.to_account_id
         WHERE t.id = $1`,
        [req.params.id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'transaction_not_found' });
      }
      const row = result.rows[0];
      const isOwner = row.initiated_by === req.user.id || row.from_user_id === req.user.id || row.to_user_id === req.user.id;
      if (req.user.role !== 'admin' && !isOwner) {
        return res.status(403).json({ error: 'forbidden' });
      }
      return res.status(200).json({ transaction: mapTransaction(row) });
    } catch (err) {
      return next(err);
    }
  });

  attachErrorHandlers(app, logger);
  return { app, logger, pool: dbPool, redis: redisClient };
}

if (require.main === module) {
  const { app, logger, pool, redis } = createTransactionApp();
  startServer(app, PORT, logger, async () => {
    if (redis && redis.isOpen) await redis.quit();
    await pool.end();
  });
}

module.exports = { createTransactionApp };
