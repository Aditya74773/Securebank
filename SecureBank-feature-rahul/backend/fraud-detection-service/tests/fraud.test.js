'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getInternalToken, signToken } = require('@securebank/shared');
const { createFraudApp, scoreRisk } = require('../src');

function createMockPool({ recentCount = 0 } = {}) {
  const alerts = [];
  return {
    async query(sql, params = []) {
      if (sql.includes('AS recent_count')) {
        return { rows: [{ recent_count: recentCount }] };
      }
      if (sql.includes('INSERT INTO fraud_alerts')) {
        const alert = {
          id: `alert-${alerts.length + 1}`,
          user_id: params[0],
          account_id: params[1],
          amount: params[2],
          risk_score: params[3],
          reasons: JSON.parse(params[4]),
          status: params[5],
          created_at: new Date().toISOString(),
        };
        alerts.push(alert);
        return { rows: [{ id: alert.id }] };
      }
      if (sql.includes('FROM fraud_alerts f')) {
        return {
          rows: alerts.map((a) => ({
            ...a,
            user_email: 'alice@securebank.local',
            user_name: 'Alice Johnson',
            account_number: 'SB1000000001',
          })),
        };
      }
      if (sql.includes('UPDATE fraud_alerts')) {
        const alert = alerts.find((a) => a.id === params[2]);
        if (!alert) return { rows: [] };
        alert.status = params[0];
        alert.reviewed_by = params[1];
        return { rows: [alert] };
      }
      return { rows: [] };
    },
    async end() {},
  };
}

test('fraud-detection-service evaluates risk, creates alerts, and allows admin review', async () => {
  assert.equal(scoreRisk({ amount: 150, recentCount: 0 }).decision, 'allow');
  assert.equal(scoreRisk({ amount: 6000, recentCount: 0 }).decision, 'flag');
  assert.equal(scoreRisk({ amount: 12000, recentCount: 5 }).decision, 'block');

  const { app } = createFraudApp({ pool: createMockPool({ recentCount: 1 }) });
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const adminToken = signToken({ id: 'admin-1', email: 'admin@securebank.local', role: 'admin' });

  try {
    const evalRes = await fetch(`${base}/fraud/evaluate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-internal-token': getInternalToken(),
      },
      body: JSON.stringify({ userId: 'user-1', accountId: 'acc-1', amount: 6000, type: 'transfer' }),
    });
    assert.equal(evalRes.status, 200);
    const evalBody = await evalRes.json();
    assert.equal(evalBody.decision, 'flag');
    assert.ok(evalBody.alertId);

    const listRes = await fetch(`${base}/fraud/alerts`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.alerts.length, 1);

    const reviewRes = await fetch(`${base}/fraud/alerts/${evalBody.alertId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'approved' }),
    });
    assert.equal(reviewRes.status, 200);
    const reviewBody = await reviewRes.json();
    assert.equal(reviewBody.alert.status, 'approved');
  } finally {
    server.close();
  }
});
