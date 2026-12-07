'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { signToken } = require('@securebank/shared');
const { createAdminApp } = require('../src');

function createMockPool() {
  const users = [
    {
      id: 'user-1',
      email: 'alice@securebank.local',
      full_name: 'Alice Johnson',
      phone: '+1-555-0101',
      role: 'customer',
      is_active: true,
      account_count: 2,
      total_balance: '47500.00',
      created_at: new Date().toISOString(),
    },
  ];
  return {
    async query(sql, params = []) {
      if (sql.includes('AS users_count')) {
        return {
          rows: [{
            users_count: 3,
            accounts_count: 3,
            total_balance: '52300.00',
            transactions_count: 2,
            payments_count: 1,
            open_fraud_alerts: 1,
          }],
        };
      }
      if (sql.includes('FROM users u')) {
        return { rows: users };
      }
      if (sql.includes('SELECT id, role, is_active FROM users WHERE id = $1')) {
        return { rows: users.filter((u) => u.id === params[0]) };
      }
      if (sql.includes('UPDATE users SET is_active')) {
        const user = users.find((u) => u.id === params[2]);
        if (!user) return { rows: [] };
        user.is_active = params[0];
        user.role = params[1];
        return { rows: [user] };
      }
      if (sql.includes('FROM audit_logs al')) {
        return {
          rows: [{
            id: 'audit-1',
            actor_id: 'admin-1',
            actor_email: 'admin@securebank.local',
            actor_role: 'admin',
            action: 'ADMIN_USER_UPDATED',
            resource_type: 'user',
            resource_id: 'user-1',
            metadata: { isActive: false },
            ip_address: '127.0.0.1',
            created_at: new Date().toISOString(),
          }],
        };
      }
      return { rows: [] };
    },
    async end() {},
  };
}

test('admin-service enforces admin RBAC and returns summary, users, and audit logs', async () => {
  const { app } = createAdminApp({ pool: createMockPool() });
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  const customerToken = signToken({ id: 'user-1', email: 'alice@securebank.local', role: 'customer' });
  const adminToken = signToken({ id: 'admin-1', email: 'admin@securebank.local', role: 'admin' });

  try {
    const forbidden = await fetch(`${base}/admin/summary`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(forbidden.status, 403);

    const summaryRes = await fetch(`${base}/admin/summary`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(summaryRes.status, 200);
    const summaryBody = await summaryRes.json();
    assert.equal(summaryBody.summary.usersCount, 3);
    assert.equal(summaryBody.summary.totalBalance, 52300);

    const selfDisable = await fetch(`${base}/admin/users/admin-1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(selfDisable.status, 400);

    const disableUser = await fetch(`${base}/admin/users/user-1`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(disableUser.status, 200);
    const updatedBody = await disableUser.json();
    assert.equal(updatedBody.user.is_active, false);

    const auditRes = await fetch(`${base}/admin/audit?limit=10`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(auditRes.status, 200);
    const auditBody = await auditRes.json();
    assert.equal(auditBody.auditLogs.length, 1);
  } finally {
    server.close();
  }
});
