'use strict';

const REDACTED_KEYS = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'token',
  'accesstoken',
  'jwt',
  'secret',
  'authorization',
  'internal_service_token',
]);

function sanitize(value) {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(sanitize);
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = REDACTED_KEYS.has(k.toLowerCase()) ? '[REDACTED]' : sanitize(v);
    }
    return out;
  }
  return value;
}

function createLogger(service) {
  const write = (level, msg, meta = {}) => {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      service,
      msg,
      ...sanitize(meta),
    };
    const line = JSON.stringify(entry);
    if (level === 'error') {
      console.error(line);
    } else {
      console.log(line);
    }
  };

  return {
    info: (msg, meta) => write('info', msg, meta),
    warn: (msg, meta) => write('warn', msg, meta),
    error: (msg, meta) => write('error', msg, meta),
  };
}

module.exports = { createLogger, sanitize };
