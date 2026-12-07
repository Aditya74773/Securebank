'use strict';

const { Pool } = require('pg');

function createPool(overrides = {}) {
  const sslEnabled = String(process.env.DB_SSL || 'false').toLowerCase() === 'true';
  return new Pool({
    host: overrides.host || process.env.DB_HOST || 'localhost',
    port: Number(overrides.port || process.env.DB_PORT || 5432),
    database: overrides.database || process.env.DB_NAME || 'securebank',
    user: overrides.user || process.env.DB_USER || 'securebank',
    password: overrides.password || process.env.DB_PASSWORD || 'change-me',
    max: Number(process.env.DB_POOL_MAX || 15),
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    ssl: sslEnabled ? { rejectUnauthorized: false } : false,
  });
}

async function checkDb(pool) {
  if (!pool) return { ok: false, error: 'pool_not_configured' };
  try {
    await pool.query('SELECT 1');
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

async function withTransaction(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {
      // Ignore rollback errors after failed query
    }
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { createPool, checkDb, withTransaction };
