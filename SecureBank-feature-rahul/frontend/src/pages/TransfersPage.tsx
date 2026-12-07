import React, { useEffect, useMemo, useState } from 'react';
import { Send, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, formatCurrency } from '../api/client';
import type { Account, Transaction } from '../types';

function previewTransferRisk(amount: number) {
  let score = 5;
  const factors: string[] = [];
  if (amount >= 10000) {
    score += 65;
    factors.push('Amount ≥ $10,000 (+65)');
  } else if (amount >= 5000) {
    score += 45;
    factors.push('Amount ≥ $5,000 (+45)');
  } else if (amount >= 2000) {
    score += 20;
    factors.push('Amount ≥ $2,000 (+20)');
  }
  if (amount >= 1000 && amount % 1000 === 0) {
    score += 10;
    factors.push('Round $1,000 increment (+10)');
  }
  score = Math.min(100, score);
  const decision = score >= 80 ? 'block' : score >= 50 ? 'flag' : 'allow';
  return { score, decision, factors };
}

export function TransfersPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [fromAccountId, setFromAccountId] = useState('');
  const [toAccountNumber, setToAccountNumber] = useState('SB1000000003');
  const [amount, setAmount] = useState('100');
  const [description, setDescription] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadData() {
    const [accRes, txRes] = await Promise.all([
      apiRequest<{ accounts: Account[] }>('/api/accounts'),
      apiRequest<{ transactions: Transaction[] }>('/api/transactions?limit=30'),
    ]);
    setAccounts(accRes.accounts);
    setTransactions(txRes.transactions);
    if (!fromAccountId && accRes.accounts.length > 0) {
      setFromAccountId(accRes.accounts[0].id);
    }
  }

  useEffect(() => {
    loadData().catch((err) => setError(err instanceof Error ? err.message : 'Failed to load transfers'));
  }, []);

  const selectedAccount = accounts.find((a) => a.id === fromAccountId);
  const numericAmount = Number(amount || 0);
  const riskPreview = useMemo(() => previewTransferRisk(Number.isFinite(numericAmount) ? numericAmount : 0), [numericAmount]);
  const projectedBalance = selectedAccount ? selectedAccount.balance - (Number.isFinite(numericAmount) ? numericAmount : 0) : 0;

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{ transaction: Transaction }>('/api/transactions/transfer', {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        body: JSON.stringify({
          fromAccountId,
          toAccountNumber,
          amount: Number(amount),
          description: description || 'Online transfer',
        }),
      });
      const msg = `Transfer ${res.transaction.status.toUpperCase()} (${formatCurrency(res.transaction.amount)}) — Fraud score: ${res.transaction.fraudScore}`;
      setMessage(msg);
      toast.success(`Settled ${formatCurrency(res.transaction.amount)} to ${toAccountNumber}`);
      setDescription('');
      await loadData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Transfer failed';
      setError(msg);
      toast.error(msg);
    }
  }

  return (
    <>
      <header className="sb-page-head">
        <div>
          <div className="sb-eyebrow">Inter-Account Clearing</div>
          <h1>Fund Transfers</h1>
          <p>ACID-compliant transfers protected by idempotency keys, UUID row locks, and fraud scoring.</p>
        </div>
      </header>

      {error && <div className="sb-alert error">{error}</div>}
      {message && <div className="sb-alert success">{message}</div>}

      <div className="sb-grid-asymmetric">
        <section className="sb-card">
          <div className="sb-card-head">
            <h2>New Transfer</h2>
            <span className="mono muted" style={{ fontSize: '0.75rem' }}>SELECT … FOR UPDATE</span>
          </div>
          <form onSubmit={handleTransfer} className="sb-form-grid">
            <label className="sb-field">
              <span className="sb-field-label">From Account</span>
              <select className="sb-select" value={fromAccountId} onChange={(e) => setFromAccountId(e.target.value)} required>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.accountNumber} ({acc.accountType}) — {formatCurrency(acc.balance)}
                  </option>
                ))}
              </select>
            </label>
            <label className="sb-field">
              <span className="sb-field-label">Recipient Account Number</span>
              <input
                className="sb-input mono"
                type="text"
                required
                value={toAccountNumber}
                onChange={(e) => setToAccountNumber(e.target.value)}
                placeholder="SB1000000003"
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
            <label className="sb-field">
              <span className="sb-field-label">Memo / Description</span>
              <input
                className="sb-input"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Invoice / Rent / Family"
              />
            </label>
            <div className="sb-form-actions">
              <button type="submit" className="sb-btn sb-btn-primary" disabled={!fromAccountId}>
                <Send size={15} />
                <span>Execute Transfer</span>
              </button>
            </div>
          </form>
        </section>

        <aside className="sb-preflight">
          <div className="sb-preflight-head">
            <h3><ShieldCheck size={15} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />Pre-Flight Risk Inspector</h3>
            <span className={`sb-pill ${riskPreview.decision}`}>{riskPreview.decision}</span>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: 6 }}>
              <span className="muted">Baseline Score (excl. 5m velocity)</span>
              <strong className="mono">{riskPreview.score} / 100</strong>
            </div>
            <div className="sb-risk-meter">
              <div className={`sb-risk-fill ${riskPreview.decision}`} style={{ width: `${riskPreview.score}%` }} />
            </div>
          </div>

          <div className="sb-kv-list">
            <div className="sb-kv-row">
              <span className="muted">Source Account</span>
              <span className="mono">{selectedAccount?.accountNumber || '—'}</span>
            </div>
            <div className="sb-kv-row">
              <span className="muted">Recipient</span>
              <span className="mono">{toAccountNumber || '—'}</span>
            </div>
            <div className="sb-kv-row">
              <span className="muted">Projected Source Balance</span>
              <span className="mono" style={{ color: projectedBalance < 0 ? 'var(--crimson)' : 'var(--ink)', fontWeight: 600 }}>
                {selectedAccount ? formatCurrency(projectedBalance, selectedAccount.currency) : '—'}
              </span>
            </div>
            <div className="sb-kv-row">
              <span className="muted">Triggered Rules</span>
              <span style={{ textAlign: 'right', fontSize: '0.8rem' }}>
                {riskPreview.factors.length > 0 ? riskPreview.factors.join(', ') : 'Baseline low-risk'}
              </span>
            </div>
          </div>
        </aside>
      </div>

      <section className="sb-card">
        <div className="sb-card-head">
          <h2>Transaction History</h2>
          <span className="mono muted" style={{ fontSize: '0.75rem' }}>{transactions.length} RECORDS</span>
        </div>
        <div className="sb-table-wrap">
          <table className="sb-table">
            <thead>
              <tr>
                <th>Date</th>
                <th>Type</th>
                <th>From</th>
                <th>To</th>
                <th>Description</th>
                <th>Fraud Score</th>
                <th>Status</th>
                <th className="right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td>{new Date(tx.createdAt).toLocaleString()}</td>
                  <td className="cap" style={{ fontWeight: 600 }}>{tx.type}</td>
                  <td className="mono">{tx.fromAccountNumber || '—'}</td>
                  <td className="mono">{tx.toAccountNumber || '—'}</td>
                  <td>{tx.description}</td>
                  <td className="mono">{tx.fraudScore}</td>
                  <td><span className={`sb-pill ${tx.status}`}>{tx.status}</span></td>
                  <td className="right mono" style={{ fontWeight: 600 }}>{formatCurrency(tx.amount, tx.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
