'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreRisk } = require('../../backend/fraud-detection-service/src');

test('scoreRisk allows normal low-value transfer', () => {
  const result = scoreRisk({ amount: 120, recentCount: 0, type: 'transfer' });
  assert.equal(result.decision, 'allow');
  assert.ok(result.riskScore < 50);
});

test('scoreRisk flags high-value transfer >= 5000', () => {
  const result = scoreRisk({ amount: 5000, recentCount: 0, type: 'transfer' });
  assert.equal(result.decision, 'flag');
  assert.ok(result.riskScore >= 50 && result.riskScore < 80);
  assert.ok(result.reasons.includes('high_amount_ge_5000'));
});

test('scoreRisk blocks very high amount with velocity', () => {
  const result = scoreRisk({ amount: 12000, recentCount: 4, type: 'transfer' });
  assert.equal(result.decision, 'block');
  assert.ok(result.riskScore >= 80);
});
