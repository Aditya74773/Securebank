'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  signToken,
  requireAuth,
  requireRole,
  requireInternalOrAuth,
  sanitize,
} = require('../../backend/shared/src');

function makeRes() {
  const res = { statusCode: 200, body: null };
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    res.body = payload;
    return res;
  };
  return res;
}

test('sanitize redacts sensitive keys recursively', () => {
  const input = {
    email: 'a@b.com',
    password: 'secret',
    nested: { token: 'jwt-123', safe: 'ok' },
  };
  const out = sanitize(input);
  assert.equal(out.email, 'a@b.com');
  assert.equal(out.password, '[REDACTED]');
  assert.equal(out.nested.token, '[REDACTED]');
  assert.equal(out.nested.safe, 'ok');
});

test('signToken and requireAuth validate Bearer JWT', () => {
  const token = signToken({
    id: 'user-1',
    email: 'alice@securebank.local',
    role: 'customer',
    full_name: 'Alice',
  });
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = makeRes();
  let called = false;
  requireAuth(req, res, () => {
    called = true;
  });
  assert.equal(called, true);
  assert.equal(req.user.id, 'user-1');
  assert.equal(req.user.role, 'customer');
});

test('requireRole blocks unauthorized role with 403', () => {
  const req = { user: { id: 'u1', role: 'customer' } };
  const res = makeRes();
  let called = false;
  requireRole('admin')(req, res, () => {
    called = true;
  });
  assert.equal(called, false);
  assert.equal(res.statusCode, 403);
});

test('requireInternalOrAuth accepts matching x-internal-token', () => {
  const req = { headers: { 'x-internal-token': 'securebank-local-internal-token' } };
  const res = makeRes();
  let called = false;
  requireInternalOrAuth(req, res, () => {
    called = true;
  });
  assert.equal(called, true);
  assert.equal(req.isInternal, true);
});
