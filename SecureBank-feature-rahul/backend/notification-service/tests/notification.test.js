'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getInternalToken, signToken } = require('@securebank/shared');
const { createNotificationApp } = require('../src');

function createMockPool() {
  const notifications = [];
  return {
    async query(sql, params = []) {
      if (sql.includes('INSERT INTO notifications')) {
        const row = {
          id: `notif-${notifications.length + 1}`,
          user_id: params[0],
          channel: params[1],
          event_type: params[2],
          recipient: params[3],
          subject: params[4],
          body: params[5],
          status: 'sent',
          created_at: new Date().toISOString(),
        };
        notifications.push(row);
        return { rows: [row] };
      }
      if (sql.includes('FROM notifications WHERE user_id = $1')) {
        return { rows: notifications.filter((n) => n.user_id === params[0]) };
      }
      if (sql.includes('FROM notifications ORDER BY')) {
        return { rows: notifications };
      }
      return { rows: [] };
    },
    async end() {},
  };
}

test('notification-service dispatches and lists notifications', async () => {
  const { app } = createNotificationApp({ pool: createMockPool() });
  const server = app.listen(0);
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const customerToken = signToken({ id: 'user-1', email: 'alice@securebank.local', role: 'customer' });

  try {
    const invalidChannel = await fetch(`${base}/notifications/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-token': getInternalToken() },
      body: JSON.stringify({ userId: 'user-1', channel: 'carrier_pigeon', body: 'Hello' }),
    });
    assert.equal(invalidChannel.status, 400);

    const sendRes = await fetch(`${base}/notifications/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-internal-token': getInternalToken() },
      body: JSON.stringify({
        userId: 'user-1',
        channel: 'email',
        eventType: 'transfer_completed',
        recipient: 'alice@securebank.local',
        subject: 'Transfer Confirmed',
        body: 'Your transfer of $100.00 completed.',
      }),
    });
    assert.equal(sendRes.status, 201);
    const sentBody = await sendRes.json();
    assert.equal(sentBody.notification.status, 'sent');

    const listRes = await fetch(`${base}/notifications`, {
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.equal(listBody.notifications.length, 1);
  } finally {
    server.close();
  }
});
