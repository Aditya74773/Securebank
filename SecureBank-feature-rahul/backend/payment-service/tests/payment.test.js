'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { signToken } = require('@securebank/shared');
const { createPaymentApp } = require('../src');

function createMockPool() {
  const accounts = [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
      user_id: 'user-1',
      account_number: 'SB1000000001',
      balance: 1000,
      currency: 'USD',
      status: 'active',
    },
  ];
  const payments = [];

  async function runQuery(sql, params = []) {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.includes('SELECT * FROM payments WHERE idempotency_key = $1')) {
      return { rows: payments.filter((p) => p.idempotency_key === params[0]) };
    }
    if (sql.includes('FROM accounts WHERE id = $1')) {
      return { rows: accounts.filter((a) => a.id === params[0]) };
    }
    if (sql.includes('UPDATE accounts SET balance = balance - $1')) {
      const acc = accounts.find((a) => a.id === params[1]);
      acc.balance = Number(acc.balance) - Number(params[0]);
      return { rows: [acc] };
    }
    if (sql.includes('INSERT INTO payments')) {
      const row = {
        id: `pay-${payments.length + 1}`,
        idempotency_key: params[0],
        account_id: params[1],
        user_id: params[2],
        biller_name: params[3],
        biller_reference: params[4],
        amount: params[5],
        currency: params.length > 7 ? params[6] : 'USD',
        status: params.length > 7 ? params[7] : 'blocked',
        fraud_status: params.length > 7 ? params[8] : 'block',
        created_at: new Date().toISOString(),
      };
      payments.push(row);
      return { rows: [row] };
    }
    if (sql.includes('FROM payments p')) {
      return { rows: payments.map((p) => ({ ...p, account_number: 'SB1000000001' })) };
    }
    return { rows: [] };
  }

  return {
    query: runQuery,
    async connect() {
      return { query: runQuery, release() {} };
    },
    async end() {},
  };
}

test('payment-service processes idempotent bill payments and rejects insufficient funds', async () => {
  const { app } = createPaymentApp({
    pool: createMockPool(),
    redis: null,
    fraudFn: async () => ({ riskScore: 5, decision: 'allow', reasons: [] }),
    notifyFn: async () => null,
  });
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const token = signToken({ id: 'user-1', email: 'alice@securebank.local', role: 'customer' });

  try {
    const payRes = await fetch(`${base}/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': 'pay-key-1',
      },
      body: JSON.stringify({
        accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        billerName: 'City Power',
        billerReference: 'INV-900',
        amount: 120,
      }),
    });
    assert.equal(payRes.status, 201);
    const payBody = await payRes.json();
    assert.equal(payBody.payment.amount, 120);

    const dupRes = await fetch(`${base}/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': 'pay-key-1',
      },
      body: JSON.stringify({
        accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        billerName: 'City Power',
        billerReference: 'INV-900',
        amount: 120,
      }),
    });
    assert.equal(dupRes.status, 200);
    const dupBody = await dupRes.json();
    assert.equal(dupBody.deduplicated, true);

    const overdraw = await fetch(`${base}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        billerName: 'City Power',
        billerReference: 'INV-901',
        amount: 5000,
      }),
    });
    assert.equal(overdraw.status, 400);
    const overBody = await overdraw.json();
    assert.equal(overBody.error, 'insufficient_funds');
  } finally {
    server.close();
  }
});
