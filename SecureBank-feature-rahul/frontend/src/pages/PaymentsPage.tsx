import React, { useEffect, useMemo, useState } from 'react';
import { CreditCard, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, formatCurrency } from '../api/client';
import type { Account, Payment } from '../types';

const PRESET_BILLERS = [
  { name: 'City Power & Electric', ref: 'INV-2026-8841', amount: '145.50' },
  { name: 'Cloud Telecom', ref: 'BILL-1001', amount: '75.00' },
  { name: 'Metro Water Utility', ref: 'MWU-4402', amount: '62.25' },
];

function previewPaymentRisk(amount: number) {
  let score = 5;
  if (amount >= 10000) score += 65;
  else if (amount >= 5000) score += 45;
  else if (amount >= 2000) score += 20;
  if (amount >= 1000 && amount % 1000 === 0) score += 10;
  if (amount >= 3000) score += 15;
  score = Math.min(100, score);
  const decision = score >= 80 ? 'block' : score >= 50 ? 'flag' : 'allow';
  return { score, decision };
}

export function PaymentsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [accountId, setAccountId] = useState('');
  const [billerName, setBillerName] = useState('City Power & Electric');
  const [billerReference, setBillerReference] = useState('INV-2026-8841');
  const [amount, setAmount] = useState('145.50');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadData() {
    const [accRes, payRes] = await Promise.all([
      apiRequest<{ accounts: Account[] }>('/api/accounts'),
      apiRequest<{ payments: Payment[] }>('/api/payments'),
    ]);
    setAccounts(accRes.accounts);
    setPayments(payRes.payments);
    if (!accountId && accRes.accounts.length > 0) {
      setAccountId(accRes.accounts[0].id);
    }
  }

  useEffect(() => {
    loadData().catch((err) => setError(err instanceof Error ? err.message : 'Failed to load payments'));
  }, []);

  const risk = useMemo(() => previewPaymentRisk(Number(amount || 0)), [amount]);

  async function handlePayment(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{ payment: Payment }>('/api/payments', {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        body: JSON.stringify({
          accountId,
          billerName,
          billerReference,
          amount: Number(amount),
        }),
      });
      const msg = `Payment to ${res.payment.billerName} recorded (${res.payment.status}).`;
      setMessage(msg);
      toast.success(msg);
      await loadData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Payment failed';
      setError(msg);
      toast.error(msg);
    }
  }

  return (
    <>
      <header className="sb-page-head">
        <div>
          <div className="sb-eyebrow">Merchant &amp; Utility Settlement</div>
          <h1>Bill &amp; Merchant Payments</h1>
          <p>Idempotent payment processing with automated fraud evaluation and email alerts.</p>
        </div>
      </header>

      {error && <div className="sb-alert error">{error}</div>}
      {message && <div className="sb-alert success">{message}</div>}

      <div className="sb-grid-asymmetric">
        <section className="sb-card">
          <div className="sb-card-head">
            <h2>Make a Payment</h2>
            <div className="sb-btn-row">
              {PRESET_BILLERS.map((b) => (
                <button
                  key={b.ref}
                  type="button"
                  className="sb-btn sb-btn-outline sb-btn-sm"
                  onClick={() => {
                    setBillerName(b.name);
                    setBillerReference(b.ref);
                    setAmount(b.amount);
                  }}
                >
                  {b.name}
                </button>
              ))}
            </div>
          </div>
          <form onSubmit={handlePayment} className="sb-form-grid">
            <label className="sb-field">
              <span className="sb-field-label">Pay From Account</span>
              <select className="sb-select" value={accountId} onChange={(e) => setAccountId(e.target.value)} required>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.accountNumber} — {formatCurrency(acc.balance)}
                  </option>
                ))}
              </select>
            </label>
            <label className="sb-field">
              <span className="sb-field-label">Biller / Merchant</span>
              <input
                className="sb-input"
                type="text"
                required
                value={billerName}
                onChange={(e) => setBillerName(e.target.value)}
              />
            </label>
            <label className="sb-field">
              <span className="sb-field-label">Reference / Invoice ID</span>
              <input
                className="sb-input mono"
                type="text"
                required
                value={billerReference}
                onChange={(e) => setBillerReference(e.target.value)}
              />
            </label>
            <label className="sb-field">
              <span className="sb-field-label">Amount (USD)</span>
              <input
                className="sb-input mono"
                type="number"
                min="0.01"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </label>
            <div className="sb-form-actions">
              <button type="submit" className="sb-btn sb-btn-primary" disabled={!accountId}>
                <CreditCard size={15} />
                <span>Submit Payment</span>
              </button>
            </div>
          </form>
        </section>

        <aside className="sb-preflight">
          <div className="sb-preflight-head">
            <h3><ShieldCheck size={15} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Payment Risk Check</h3>
            <span className={`sb-pill ${risk.decision}`}>{risk.decision}</span>
          </div>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 6 }}>
              <span className="muted">Payment Rule Score</span>
              <strong className="mono">{risk.score} / 100</strong>
            </div>
            <div className="sb-risk-meter">
              <div className={`sb-risk-fill ${risk.decision}`} style={{ width: `${risk.score}%` }} />
            </div>
          </div>
          <div className="sb-kv-list">
            <div className="sb-kv-row">
              <span className="muted">Merchant</span>
              <span>{billerName || '—'}</span>
            </div>
            <div className="sb-kv-row">
              <span className="muted">Invoice Reference</span>
              <span className="mono">{billerReference || '—'}</span>
            </div>
            <div className="sb-kv-row">
              <span className="muted">Settlement Amount</span>
              <span className="mono" style={{ fontWeight: 600 }}>{formatCurrency(Number(amount || 0))}</span>
            </div>
          </div>
        </aside>
      </div>

      <section className="sb-card">
        <div className="sb-card-head">
          <h2>Payment History</h2>
          <span className="mono muted" style={{ fontSize: '0.75rem' }}>{payments.length} RECORDS</span>
        </div>
        <div className="sb-table-wrap">
          <table className="sb-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Account</th>
                <th>Biller</th>
                <th>Reference</th>
                <th>Status</th>
                <th className="right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id}>
                  <td>{new Date(p.createdAt).toLocaleString()}</td>
                  <td className="mono">{p.accountNumber || p.accountId}</td>
                  <td>{p.billerName}</td>
                  <td className="mono">{p.billerReference}</td>
                  <td><span className={`sb-pill ${p.status}`}>{p.status}</span></td>
                  <td className="right mono" style={{ fontWeight: 600 }}>{formatCurrency(p.amount, p.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
