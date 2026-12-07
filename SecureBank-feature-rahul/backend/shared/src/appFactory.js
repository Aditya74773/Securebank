'use strict';

const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const { createLogger } = require('./logger');
const { createMetrics } = require('./metrics');
const { checkDb } = require('./db');
const { checkRedis } = require('./redis');

function createServiceApp({ serviceName, pool = null, redis = null, checkRedisReady = false }) {
  const app = express();
  const logger = createLogger(serviceName);
  const metrics = createMetrics(serviceName);

  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.use((req, res, next) => {
    const requestId = req.headers['x-request-id'] || crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader('x-request-id', requestId);

    const start = Date.now();
    res.on('finish', () => {
      if (req.path === '/health' || req.path === '/metrics') return;
      logger.info('http_request', {
        requestId,
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    next();
  });

  app.use(metrics.middleware);

  app.get('/health', (req, res) => {
    res.status(200).json({
      status: 'ok',
      service: serviceName,
      uptime: Math.floor(process.uptime()),
    });
  });

  app.get('/ready', async (req, res) => {
    const dbStatus = pool ? await checkDb(pool) : { ok: true, skipped: true };
    const redisStatus = checkRedisReady ? await checkRedis(redis) : { ok: true, skipped: true };
    const ready = dbStatus.ok && redisStatus.ok;
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ready' : 'not_ready',
      service: serviceName,
      checks: { database: dbStatus, redis: redisStatus },
    });
  });

  app.get('/metrics', metrics.handler);

  return { app, logger, metrics };
}

function attachErrorHandlers(app, logger) {
  app.use((req, res) => {
    res.status(404).json({ error: 'not_found', path: req.path });
  });

  app.use((err, req, res, _next) => {
    const status = err.statusCode || 500;
    if (status >= 500) {
      logger.error('unhandled_error', { requestId: req.requestId, error: err.message });
    }
    res.status(status).json({
      error: err.code || (status >= 500 ? 'internal_error' : 'bad_request'),
      message: status >= 500 ? 'Internal server error' : err.message,
    });
  });
}

function startServer(app, port, logger, onClose) {
  const server = app.listen(port, () => {
    logger.info('listening', { port: Number(port) });
  });

  const shutdown = async (signal) => {
    logger.info('shutting_down', { signal });
    server.close(async () => {
      if (onClose) {
        try {
          await onClose();
        } catch (_) {
          // Ignore cleanup errors on exit
        }
      }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  return server;
}

module.exports = { createServiceApp, attachErrorHandlers, startServer };
