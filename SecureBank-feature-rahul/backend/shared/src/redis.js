'use strict';

const { createClient } = require('redis');

function createRedisClient(logger) {
  const host = process.env.REDIS_HOST;
  if (!host) return null;

  const port = Number(process.env.REDIS_PORT || 6379);
  const client = createClient({
    socket: {
      host,
      port,
      reconnectStrategy: (retries) => Math.min(retries * 200, 5000),
    },
  });

  client.on('error', (err) => {
    if (logger) logger.warn('redis_error', { error: err.message });
  });

  client.connect().catch((err) => {
    if (logger) logger.warn('redis_connect_failed', { error: err.message });
  });

  return client;
}

async function checkRedis(client) {
  if (!client) return { ok: true, skipped: true };
  if (!client.isOpen) return { ok: false, error: 'redis_disconnected' };
  try {
    await client.ping();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

module.exports = { createRedisClient, checkRedis };
