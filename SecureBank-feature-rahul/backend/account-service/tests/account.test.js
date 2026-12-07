'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { signToken } = require('@securebank/shared');
const { createAccountApp } = require('../src');

function createMockPool() {
  const accounts = [];
  return {
    async query(sql, params = []) {
      if (sql.includes('INSERT INTO accounts')) {
        const row = {
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
          user_id: params[0],
          account_number: params[1],
          account_type: params[2],
          balance: params[3],
          currency: params[4],
          status: 'active',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        accounts.push(row);
        return { rows: [row] };
      }
      if (sql.includes('SELECT * FROM accounts WHERE user_id = $1')) {
        return { rows: accounts.filter((a) => a.user_id === params[0]) };
      }
      if (sql.includes('SELECT * FROM accounts WHERE id = $1')) {
        return { rows: accounts.filter((a) => a.id === params[0]) };
      }
      if (sql.includes('UPDATE accounts')) {
        const acc = accounts.find((a) => a.id === params[1]);
        if (!acc) return { rows: [] };
        acc.status = params[0];
        return { rows: [acc] };
      }
      return { rows: [] };
    },
    async end() {},
  };
}

test('account-service create, list, RBAC ownership, and admin status update', async () => {
  const { app } = createAccountApp({ pool: createMockPool(), redis: null });
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  const aliceToken = signToken({ id: 'user-alice', email: 'alice@securebank.local', role: 'customer' });
  const bobToken = signToken({ id: 'user-bob', email: 'bob@securebank.local', role: 'customer' });
  const adminToken = signToken({ id: 'user-admin', email: 'admin@securebank.local', role: 'admin' });

  try {
    const createRes = await fetch(`${base}/accounts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
      body: JSON.stringify({ accountType: 'checking', initialDeposit: 500 }),
    });
    assert.equal(createRes.status, 201);
    const { account } = await createRes.json();
    assert.equal(account.balance, 500);
    assert.match(account.accountNumber, /^SB\d{10}$/);

    const listRes = await fetch(`${base}/accounts`, {
      headers: { Authorization: `Bearer ${aliceToken}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.accounts.length, 1);

    const forbidden = await fetch(`${base}/accounts/${account.id}`, {
      headers: { Authorization: `Bearer ${bobToken}` },
    });
    assert.equal(forbidden.status, 403);

    const freezeCustomer = await fetch(`${base}/accounts/${account.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${aliceToken}` },
      body: JSON.stringify({ status: 'frozen' }),
    });
    assert.equal(freezeCustomer.status, 403);

    const freezeAdmin = await fetch(`${base}/accounts/${account.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'frozen' }),
    });
    assert.equal(freezeAdmin.status, 200);
    const frozenBody = await freezeAdmin.json();
    assert.equal(frozenBody.account.status, 'frozen');
  } finally {
    server.close();
  }
});
