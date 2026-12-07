'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { signToken } = require('@securebank/shared');
const { createTransactionApp } = require('../src');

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
    {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
      user_id: 'user-2',
      account_number: 'SB1000000002',
      balance: 200,
      currency: 'USD',
      status: 'active',
    },
  ];
  const transactions = [];

  async function runQuery(sql, params = []) {
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
    if (sql.includes('SELECT * FROM transactions WHERE idempotency_key = $1')) {
      return { rows: transactions.filter((t) => t.idempotency_key === params[0]) };
    }
    if (sql.includes('SELECT id FROM accounts WHERE id = $1') || sql.includes('SELECT * FROM accounts WHERE id = $1')) {
      return { rows: accounts.filter((a) => a.id === params[0]) };
    }
    if (sql.includes('SELECT * FROM accounts WHERE id = ANY($1::uuid[])')) {
      const ids = params[0] || [];
      return { rows: accounts.filter((a) => ids.includes(a.id)) };
    }
    if (sql.includes('UPDATE accounts SET balance = balance + $1')) {
      const acc = accounts.find((a) => a.id === params[1]);
      acc.balance = Number(acc.balance) + Number(params[0]);
      return { rows: [acc] };
    }
    if (sql.includes('UPDATE accounts SET balance = balance - $1')) {
      const acc = accounts.find((a) => a.id === params[1]);
      acc.balance = Number(acc.balance) - Number(params[0]);
      return { rows: [acc] };
    }
    if (sql.includes("INSERT INTO transactions") && sql.includes("'deposit'")) {
      const row = {
        id: `tx-${transactions.length + 1}`,
        idempotency_key: params[0],
        to_account_id: params[1],
        initiated_by: params[2],
        type: 'deposit',
        amount: params[3],
        currency: params[4],
        status: 'completed',
        description: params[5],
        fraud_score: 0,
        created_at: new Date().toISOString(),
      };
      transactions.push(row);
      return { rows: [row] };
    }
    if (sql.includes("INSERT INTO transactions") && sql.includes("'transfer'")) {
      const row = {
        id: `tx-${transactions.length + 1}`,
        idempotency_key: params[0],
        from_account_id: params[1],
        to_account_id: params[2],
        initiated_by: params[3],
        type: 'transfer',
        amount: params[4],
        currency: params.length > 7 ? params[5] : 'USD',
        status: params.length > 7 ? params[6] : 'blocked',
        description: params.length > 7 ? params[7] : params[5],
        fraud_score: params.length > 7 ? params[8] : params[6],
        created_at: new Date().toISOString(),
      };
      transactions.push(row);
      return { rows: [row] };
    }
    return { rows: [] };
  }

  return {
    accounts,
    query: runQuery,
    async connect() {
      return { query: runQuery, release() {} };
    },
    async end() {},
  };
}

test('transaction-service handles deposits, idempotent transfers, and fraud blocks', async () => {
  const pool = createMockPool();
  const { app } = createTransactionApp({
    pool,
    redis: null,
    fraudFn: async ({ amount }) => (
      amount >= 10000
        ? { riskScore: 90, decision: 'block', reasons: ['very_high_amount_ge_10000'] }
        : { riskScore: 5, decision: 'allow', reasons: [] }
    ),
    notifyFn: async () => null,
  });
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const token = signToken({ id: 'user-1', email: 'alice@securebank.local', role: 'customer' });

  try {
    const dep = await fetch(`${base}/transactions/deposit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', amount: 200 }),
    });
    assert.equal(dep.status, 201);
    assert.equal(pool.accounts[0].balance, 1200);

    const txRes = await fetch(`${base}/transactions/transfer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': 'tx-idem-1',
      },
      body: JSON.stringify({
        fromAccountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        toAccountId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
        amount: 300,
      }),
    });
    assert.equal(txRes.status, 201);
    assert.equal(pool.accounts[0].balance, 900);
    assert.equal(pool.accounts[1].balance, 500);

    const dup = await fetch(`${base}/transactions/transfer`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        'Idempotency-Key': 'tx-idem-1',
      },
      body: JSON.stringify({
        fromAccountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        toAccountId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
        amount: 300,
      }),
    });
    assert.equal(dup.status, 200);
    const dupBody = await dup.json();
    assert.equal(dupBody.deduplicated, true);

    const blocked = await fetch(`${base}/transactions/transfer`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        fromAccountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
        toAccountId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
        amount: 12000,
      }),
    });
    assert.equal(blocked.status, 403);
  } finally {
    server.close();
  }
});
