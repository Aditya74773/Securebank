import React, { useEffect, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Check, Copy, PlusCircle, Wallet, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, formatCurrency } from '../api/client';
import type { Account } from '../types';

export function AccountsPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountType, setAccountType] = useState<'checking' | 'savings'>('checking');
  const [initialDeposit, setInitialDeposit] = useState('500');
  const [depositAccountId, setDepositAccountId] = useState('');
  const [depositAmount, setDepositAmount] = useState('250');
  const [openCreateModal, setOpenCreateModal] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  async function loadAccounts() {
    const data = await apiRequest<{ accounts: Account[] }>('/api/accounts');
    setAccounts(data.accounts);
    if (!depositAccountId && data.accounts.length > 0) {
      setDepositAccountId(data.accounts[0].id);
    }
  }

  useEffect(() => {
    loadAccounts().catch((err) => setError(err instanceof Error ? err.message : 'Failed to load accounts'));
  }, []);

  async function handleCreateAccount(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await apiRequest<{ account: Account }>('/api/accounts', {
        method: 'POST',
        body: JSON.stringify({
          accountType,
          initialDeposit: Number(initialDeposit || 0),
        }),
      });
      const msg = `Opened ${res.account.accountType} account ${res.account.accountNumber}`;
      setMessage(msg);
      toast.success(msg);
      setOpenCreateModal(false);
      await loadAccounts();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create account';
      setError(msg);
      toast.error(msg);
    }
  }

  async function handleDeposit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await apiRequest('/api/transactions/deposit', {
        method: 'POST',
        idempotencyKey: crypto.randomUUID(),
        body: JSON.stringify({
          accountId: depositAccountId,
          amount: Number(depositAmount),
          description: 'Portal deposit',
        }),
      });
      const msg = `Deposited ${formatCurrency(Number(depositAmount))} successfully.`;
      setMessage(msg);
      toast.success(msg);
      await loadAccounts();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Deposit failed';
      setError(msg);
      toast.error(msg);
    }
  }

  async function copyNumber(acc: Account) {
    try {
      await navigator.clipboard.writeText(acc.accountNumber);
      setCopiedId(acc.id);
      toast.success(`Copied ${acc.accountNumber}`);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      toast.error('Clipboard unavailable');
    }
  }

  return (
    <>
      <header className="sb-page-head">
        <div>
          <div className="sb-eyebrow">Deposit &amp; Ledger Instruments</div>
          <h1>Accounts</h1>
          <p>Manage checking &amp; savings passbooks, copy routing numbers, and fund deposits.</p>
        </div>

        <Dialog.Root open={openCreateModal} onOpenChange={setOpenCreateModal}>
          <Dialog.Trigger asChild>
            <button type="button" className="sb-btn sb-btn-primary">
              <PlusCircle size={16} />
              <span>Open New Account</span>
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="sb-dialog-overlay" />
            <Dialog.Content className="sb-dialog-content">
              <div className="sb-dialog-head">
                <div>
                  <Dialog.Title className="sb-dialog-title">Open New Account</Dialog.Title>
                  <Dialog.Description className="sb-dialog-desc">
                    Provision an active checking or savings ledger with an optional opening balance.
                  </Dialog.Description>
                </div>
                <Dialog.Close asChild>
                  <button type="button" className="sb-icon-btn" aria-label="Close">
                    <X size={15} />
                  </button>
                </Dialog.Close>
              </div>
              <form onSubmit={handleCreateAccount} className="sb-form-stack">
                <label className="sb-field">
                  <span className="sb-field-label">Account Type</span>
                  <select
                    className="sb-select"
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value as 'checking' | 'savings')}
                  >
                    <option value="checking">Checking Account</option>
                    <option value="savings">Savings Account</option>
                  </select>
                </label>
                <label className="sb-field">
                  <span className="sb-field-label">Initial Deposit (USD)</span>
                  <input
                    className="sb-input mono"
                    type="number"
                    min="0"
                    step="0.01"
                    value={initialDeposit}
                    onChange={(e) => setInitialDeposit(e.target.value)}
                  />
                </label>
                <div className="sb-btn-row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
                  <Dialog.Close asChild>
                    <button type="button" className="sb-btn sb-btn-outline">Cancel</button>
                  </Dialog.Close>
                  <button type="submit" className="sb-btn sb-btn-primary">
                    <PlusCircle size={15} />
                    <span>Create Account</span>
                  </button>
                </div>
              </form>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </header>

      {error && <div className="sb-alert error">{error}</div>}
      {message && <div className="sb-alert success">{message}</div>}

      <section className="sb-grid-3">
        {accounts.map((acc) => (
          <div className="sb-passbook" key={acc.id}>
            <div className="sb-passbook-top">
              <span className="sb-passbook-type">
                <Wallet size={14} /> {acc.accountType}
              </span>
              <span className={`sb-pill ${acc.status}`}>{acc.status}</span>
            </div>
            <div className="sb-passbook-num-row">
              <span className="sb-passbook-num">{acc.accountNumber}</span>
              <button
                type="button"
                className="sb-icon-btn"
                onClick={() => copyNumber(acc)}
                title="Copy account number"
              >
                {copiedId === acc.id ? <Check size={13} /> : <Copy size={13} />}
              </button>
            </div>
            <div className="sb-passbook-balance">{formatCurrency(acc.balance, acc.currency)}</div>
            <div className="muted" style={{ fontSize: '0.78rem' }}>
              Opened {new Date(acc.createdAt).toLocaleDateString()}
            </div>
          </div>
        ))}
      </section>

      <div className="sb-grid-2">
        <section className="sb-card">
          <div className="sb-card-head">
            <h2>Quick Deposit</h2>
            <span className="mono muted" style={{ fontSize: '0.74rem' }}>IDEMPOTENT</span>
          </div>
          <form onSubmit={handleDeposit} className="sb-form-stack">
            <label className="sb-field">
              <span className="sb-field-label">Target Account</span>
              <select className="sb-select" value={depositAccountId} onChange={(e) => setDepositAccountId(e.target.value)}>
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.accountNumber} ({acc.accountType}) — {formatCurrency(acc.balance)}
                  </option>
                ))}
              </select>
            </label>
            <label className="sb-field">
              <span className="sb-field-label">Amount (USD)</span>
              <input
                className="sb-input mono"
                type="number"
                min="1"
                step="0.01"
                required
                value={depositAmount}
                onChange={(e) => setDepositAmount(e.target.value)}
              />
            </label>
            <button type="submit" className="sb-btn sb-btn-primary" disabled={!depositAccountId}>
              <Wallet size={15} />
              <span>Deposit Funds</span>
            </button>
          </form>
        </section>

        <section className="sb-card">
          <div className="sb-card-head">
            <h2>Account Directory</h2>
          </div>
          <div className="sb-table-wrap">
            <table className="sb-table">
              <thead>
                <tr>
                  <th>Account Number</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th className="right">Balance</th>
                </tr>
              </thead>
              <tbody>
                {accounts.map((acc) => (
                  <tr key={acc.id}>
                    <td className="mono">{acc.accountNumber}</td>
                    <td className="cap">{acc.accountType}</td>
                    <td><span className={`sb-pill ${acc.status}`}>{acc.status}</span></td>
                    <td className="right mono" style={{ fontWeight: 600 }}>{formatCurrency(acc.balance, acc.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
