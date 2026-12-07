import assert from 'node:assert/strict';
import crypto from 'node:crypto';

const BASE = process.env.API_BASE_URL || `http://localhost:${process.env.GATEWAY_PORT || '8085'}`;

async function api(path, { method = 'GET', token, body, idempotencyKey } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function main() {
  console.log(`Running SecureBank integration suite against ${BASE}`);

  const gwHealth = await api('/health');
  assert.equal(gwHealth.status, 200);

  // 1. Register a fresh synthetic user
  const email = `int-${Date.now()}@securebank.local`;
  const reg = await api('/api/auth/register', {
    method: 'POST',
    body: { email, password: 'TestUser123!', fullName: 'Integration Tester' },
  });
  assert.equal(reg.status, 201, `Expected 201 register, got ${reg.status}`);
  const token = reg.data.token;

  // 2. RBAC check: customer must be forbidden from /api/admin/users
  const forbidden = await api('/api/admin/users', { token });
  assert.equal(forbidden.status, 403);

  // 3. Create 2 accounts
  const acc1Res = await api('/api/accounts', {
    method: 'POST',
    token,
    body: { accountType: 'checking', initialDeposit: 1000 },
  });
  assert.equal(acc1Res.status, 201);
  const acc1 = acc1Res.data.account;

  const acc2Res = await api('/api/accounts', {
    method: 'POST',
    token,
    body: { accountType: 'savings', initialDeposit: 200 },
  });
  assert.equal(acc2Res.status, 201);
  const acc2 = acc2Res.data.account;

  // 4. Deposit funds
  const dep = await api('/api/transactions/deposit', {
    method: 'POST',
    token,
    idempotencyKey: crypto.randomUUID(),
    body: { accountId: acc1.id, amount: 500, description: 'Integration deposit' },
  });
  assert.equal(dep.status, 201);

  // 5. Transfer with Idempotency-Key deduplication
  const idemKey = crypto.randomUUID();
  const tx1 = await api('/api/transactions/transfer', {
    method: 'POST',
    token,
    idempotencyKey: idemKey,
    body: { fromAccountId: acc1.id, toAccountId: acc2.id, amount: 250, description: 'Idempotent transfer' },
  });
  assert.equal(tx1.status, 201);

  const txDup = await api('/api/transactions/transfer', {
    method: 'POST',
    token,
    idempotencyKey: idemKey,
    body: { fromAccountId: acc1.id, toAccountId: acc2.id, amount: 250, description: 'Idempotent transfer' },
  });
  assert.equal(txDup.status, 200);
  assert.equal(txDup.data.deduplicated, true);

  // Verify balances: acc1 = 1000 + 500 - 250 = 1250; acc2 = 200 + 250 = 450
  const acc1After = await api(`/api/accounts/${acc1.id}`, { token });
  const acc2After = await api(`/api/accounts/${acc2.id}`, { token });
  assert.equal(acc1After.data.account.balance, 1250);
  assert.equal(acc2After.data.account.balance, 450);

  // 6. Insufficient funds rejection
  const overdraw = await api('/api/transactions/transfer', {
    method: 'POST',
    token,
    idempotencyKey: crypto.randomUUID(),
    body: { fromAccountId: acc1.id, toAccountId: acc2.id, amount: 9999 },
  });
  assert.equal(overdraw.status, 400);
  assert.equal(overdraw.data.error, 'insufficient_funds');

  // 7. Bill payment
  const pay = await api('/api/payments', {
    method: 'POST',
    token,
    idempotencyKey: crypto.randomUUID(),
    body: {
      accountId: acc1.id,
      billerName: 'Cloud Telecom',
      billerReference: 'BILL-1001',
      amount: 75,
    },
  });
  assert.equal(pay.status, 201);

  // 8. Admin login & oversight check
  const adminLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@securebank.local', password: 'AdminPass123!' },
  });
  assert.equal(adminLogin.status, 200);
  const adminToken = adminLogin.data.token;

  const summary = await api('/api/admin/summary', { token: adminToken });
  assert.equal(summary.status, 200);
  assert.ok(summary.data.summary.usersCount >= 4);

  const audit = await api('/api/admin/audit?limit=10', { token: adminToken });
  assert.equal(audit.status, 200);
  assert.ok(audit.data.auditLogs.length > 0);

  console.log('All SecureBank integration assertions PASSED!');
}

main().catch((err) => {
  console.error('Integration test FAILED:', err);
  process.exit(1);
});
