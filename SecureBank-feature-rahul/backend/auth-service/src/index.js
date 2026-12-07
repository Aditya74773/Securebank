'use strict';

require('dotenv').config();

const bcrypt = require('bcryptjs');
const {
  createServiceApp,
  attachErrorHandlers,
  startServer,
  createPool,
  signToken,
  requireAuth,
  recordAudit,
  callService,
} = require('@securebank/shared');

const PORT = Number(process.env.PORT || 3001);
const SALT_ROUNDS = Number(process.env.PASSWORD_SALT_ROUNDS || 10);
const NOTIFICATION_SERVICE_URL = process.env.NOTIFICATION_SERVICE_URL || 'http://notification-service:3006';

function isValidEmail(email) {
  return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function createAuthApp({ pool, notifyFn } = {}) {
  const dbPool = pool || createPool();
  const sendNotification = notifyFn || ((payload, requestId) =>
    callService(NOTIFICATION_SERVICE_URL, '/notifications/send', {
      method: 'POST',
      body: payload,
      requestId,
      timeoutMs: 2500,
    }).catch(() => null)
  );

  const { app, logger } = createServiceApp({
    serviceName: 'auth-service',
    pool: dbPool,
  });

  app.post('/auth/register', async (req, res, next) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const fullName = String(req.body?.fullName || req.body?.full_name || '').trim();
      const phone = String(req.body?.phone || '').trim();

      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'validation_error', message: 'Valid email is required' });
      }
      if (password.length < 8) {
        return res.status(400).json({ error: 'validation_error', message: 'Password must be at least 8 characters' });
      }
      if (fullName.length < 2) {
        return res.status(400).json({ error: 'validation_error', message: 'Full name is required' });
      }

      const existing = await dbPool.query('SELECT id FROM users WHERE email = $1', [email]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ error: 'email_exists', message: 'Email is already registered' });
      }

      const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
      const inserted = await dbPool.query(
        `INSERT INTO users (email, password_hash, full_name, phone, role)
         VALUES ($1, $2, $3, $4, 'customer')
         RETURNING id, email, full_name, phone, role, is_active, created_at`,
        [email, passwordHash, fullName, phone]
      );

      const user = inserted.rows[0];
      const token = signToken(user);

      await recordAudit(dbPool, {
        actorId: user.id,
        actorRole: user.role,
        action: 'USER_REGISTERED',
        resourceType: 'user',
        resourceId: user.id,
        metadata: { email: user.email },
        ipAddress: req.ip,
      });

      sendNotification({
        userId: user.id,
        channel: 'email',
        eventType: 'user_registered',
        recipient: user.email,
        subject: 'Welcome to SecureBank',
        body: `Hello ${user.full_name}, your SecureBank digital banking profile is now active.`,
      }, req.requestId);

      return res.status(201).json({
        token,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          phone: user.phone,
          role: user.role,
          createdAt: user.created_at,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/auth/login', async (req, res, next) => {
    try {
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');

      if (!email || !password) {
        return res.status(400).json({ error: 'validation_error', message: 'Email and password are required' });
      }

      const result = await dbPool.query(
        `SELECT id, email, password_hash, full_name, phone, role, is_active
         FROM users WHERE email = $1`,
        [email]
      );

      if (result.rows.length === 0) {
        await recordAudit(dbPool, {
          action: 'USER_LOGIN_FAILED',
          resourceType: 'user',
          metadata: { email, reason: 'not_found' },
          ipAddress: req.ip,
        });
        return res.status(401).json({ error: 'invalid_credentials', message: 'Invalid email or password' });
      }

      const user = result.rows[0];
      if (!user.is_active) {
        return res.status(403).json({ error: 'account_disabled', message: 'User account is disabled' });
      }

      const valid = await bcrypt.compare(password, user.password_hash);
      if (!valid) {
        await recordAudit(dbPool, {
          actorId: user.id,
          actorRole: user.role,
          action: 'USER_LOGIN_FAILED',
          resourceType: 'user',
          resourceId: user.id,
          metadata: { reason: 'bad_password' },
          ipAddress: req.ip,
        });
        return res.status(401).json({ error: 'invalid_credentials', message: 'Invalid email or password' });
      }

      const token = signToken(user);

      await recordAudit(dbPool, {
        actorId: user.id,
        actorRole: user.role,
        action: 'USER_LOGIN_SUCCESS',
        resourceType: 'user',
        resourceId: user.id,
        ipAddress: req.ip,
      });

      sendNotification({
        userId: user.id,
        channel: 'in_app',
        eventType: 'login_alert',
        recipient: user.email,
        subject: 'New SecureBank Sign-In',
        body: `A new sign-in to your SecureBank account was detected at ${new Date().toISOString()}.`,
      }, req.requestId);

      return res.status(200).json({
        token,
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          phone: user.phone,
          role: user.role,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/auth/me', requireAuth, async (req, res, next) => {
    try {
      const result = await dbPool.query(
        `SELECT id, email, full_name, phone, role, is_active, created_at
         FROM users WHERE id = $1`,
        [req.user.id]
      );
      if (result.rows.length === 0) {
        return res.status(404).json({ error: 'user_not_found' });
      }
      const user = result.rows[0];
      return res.status(200).json({
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          phone: user.phone,
          role: user.role,
          isActive: user.is_active,
          createdAt: user.created_at,
        },
      });
    } catch (err) {
      return next(err);
    }
  });

  app.post('/auth/validate', requireAuth, (req, res) => {
    res.status(200).json({ valid: true, user: req.user });
  });

  attachErrorHandlers(app, logger);
  return { app, logger, pool: dbPool };
}

if (require.main === module) {
  const { app, logger, pool } = createAuthApp();
  startServer(app, PORT, logger, () => pool.end());
}

module.exports = { createAuthApp };
