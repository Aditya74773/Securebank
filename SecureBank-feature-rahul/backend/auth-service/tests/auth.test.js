'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createAuthApp } = require('../src');

function createMockPool() {
  const users = [];
  return {
    async query(sql, params = []) {
      if (sql.includes('SELECT id FROM users WHERE email')) {
        return { rows: users.filter((u) => u.email === params[0]) };
      }
      if (sql.includes('INSERT INTO users')) {
        const user = {
          id: `uuid-${users.length + 1}`,
          email: params[0],
          password_hash: params[1],
          full_name: params[2],
          phone: params[3],
          role: 'customer',
          is_active: true,
          created_at: new Date().toISOString(),
        };
        users.push(user);
        return { rows: [user] };
      }
      if (sql.includes('FROM users WHERE email = $1')) {
        return { rows: users.filter((u) => u.email === params[0]) };
      }
      if (sql.includes('FROM users WHERE id = $1')) {
        return { rows: users.filter((u) => u.id === params[0]) };
      }
      return { rows: [] };
    },
    async end() {},
  };
}

test('auth-service register, login, and /auth/me lifecycle', async () => {
  const { app } = createAuthApp({
    pool: createMockPool(),
    notifyFn: async () => null,
  });

  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);

    const reg = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'unit@securebank.local',
        password: 'Password123!',
        fullName: 'Unit Tester',
      }),
    });
    assert.equal(reg.status, 201);
    const regBody = await reg.json();
    assert.ok(regBody.token);
    assert.equal(regBody.user.role, 'customer');

    const dup = await fetch(`${base}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'unit@securebank.local',
        password: 'Password123!',
        fullName: 'Unit Tester',
      }),
    });
    assert.equal(dup.status, 409);

    const login = await fetch(`${base}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'unit@securebank.local',
        password: 'Password123!',
      }),
    });
    assert.equal(login.status, 200);
    const loginBody = await login.json();

    const me = await fetch(`${base}/auth/me`, {
      headers: { Authorization: `Bearer ${loginBody.token}` },
    });
    assert.equal(me.status, 200);
    const meBody = await me.json();
    assert.equal(meBody.user.email, 'unit@securebank.local');
  } finally {
    server.close();
  }
});
