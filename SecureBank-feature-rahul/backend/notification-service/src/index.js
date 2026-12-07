'use strict';

require('dotenv').config();

const {
  createServiceApp,
  attachErrorHandlers,
  startServer,
  createPool,
  requireAuth,
  requireInternalOrAuth,
} = require('@securebank/shared');

const PORT = Number(process.env.PORT || 3006);

function createNotificationApp({ pool } = {}) {
  const dbPool = pool || createPool();
  const { app, logger } = createServiceApp({
    serviceName: 'notification-service',
    pool: dbPool,
  });

  app.post('/notifications/send', requireInternalOrAuth, async (req, res, next) => {
    try {
      const userId = req.body?.userId || req.user?.id;
      const channel = String(req.body?.channel || 'email').toLowerCase();
      const eventType = String(req.body?.eventType || 'general');
      const recipient = String(req.body?.recipient || req.user?.email || 'customer@securebank.local');
      const subject = String(req.body?.subject || 'SecureBank Notification').slice(0, 250);
      const body = String(req.body?.body || '').trim();

      if (!userId || !body) {
        return res.status(400).json({ error: 'validation_error', message: 'userId and body are required' });
      }
      if (!['email', 'sms', 'in_app'].includes(channel)) {
        return res.status(400).json({ error: 'validation_error', message: 'channel must be email, sms, or in_app' });
      }

      const inserted = await dbPool.query(
        `INSERT INTO notifications (user_id, channel, event_type, recipient, subject, body, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'sent')
         RETURNING *`,
        [userId, channel, eventType, recipient, subject, body]
      );

      logger.info('notification_dispatched', {
        notificationId: inserted.rows[0].id,
        channel,
        eventType,
      });

      return res.status(201).json({ notification: inserted.rows[0] });
    } catch (err) {
      return next(err);
    }
  });

  app.get('/notifications', requireAuth, async (req, res, next) => {
    try {
      const result = req.user.role === 'admin' && req.query.all === 'true'
        ? await dbPool.query('SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100')
        : await dbPool.query(
            'SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
            [req.user.id]
          );

      return res.status(200).json({ notifications: result.rows });
    } catch (err) {
      return next(err);
    }
  });

  attachErrorHandlers(app, logger);
  return { app, logger, pool: dbPool };
}

if (require.main === module) {
  const { app, logger, pool } = createNotificationApp();
  startServer(app, PORT, logger, () => pool.end());
}

module.exports = { createNotificationApp };
