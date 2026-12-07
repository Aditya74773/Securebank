'use strict';

const { getInternalToken } = require('./authMiddleware');

async function callService(baseUrl, path, {
  method = 'GET',
  body,
  token,
  useInternalToken = true,
  requestId,
  timeoutMs = 5000,
} = {}) {
  const url = `${baseUrl.replace(/\/$/, '')}${path}`;
  const headers = { 'Content-Type': 'application/json' };
  if (useInternalToken) headers['x-internal-token'] = getInternalToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (requestId) headers['x-request-id'] = requestId;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = { raw: text };
    }
    return { ok: response.ok, status: response.status, data };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { callService };
