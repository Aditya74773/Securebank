import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownLeft, ArrowUpRight, Bell, Check, Copy, CreditCard, ShieldCheck, Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, formatCurrency } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { Account, NotificationItem, Transaction } from '../types';

export function DashboardPage() {
  const { user } = useAuth();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      apiRequest<{ accounts: Account[] }>('/api/accounts'),
      apiRequest<{ transactions: Transaction[] }>('/api/transactions?limit=8'),
      apiRequest<{ notifications: NotificationItem[] }>('/api/notifications'),
    ])
      .then(([accRes, txRes, notifRes]) => {
        setAccounts(accRes.accounts);
        setTransactions(txRes.transactions);
        setNotifications(notifRes.notifications.slice(0, 5));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load dashboard'))
      .finally(() => setLoading(false));
  }, []);

  const totalBalance = accounts.reduce((sum, a) => sum + a.balance, 0);
  const checkingTotal = accounts
    .filter((a) => a.accountType === 'checking')
    .reduce((sum, a) => sum + a.balance, 0);
  const savingsTotal = accounts
    .filter((a) => a.accountType === 'savings')
    .reduce((sum, a) => sum + a.balance, 0);

  const checkingPct = totalBalance > 0 ? Math.round((checkingTotal / totalBalance) * 100) : 0;
  const savingsPct = totalBalance > 0 ? 100 - checkingPct : 0;

  async function copyAccountNumber(acc: Account) {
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
          <div className="sb-eyebrow">Treasury Overview</div>
          <h1>Welcome back, {user?.fullName}</h1>
          <p>Live account positions, recent clearing activity, and security notifications.</p>
        </div>
        <div className="sb-head-actions">
          <Link to="/transfers" className="sb-btn sb-btn-primary">
            <ArrowUpRight size={16} />
            <span>Send Money</span>
          </Link>
          <Link to="/payments" className="sb-btn sb-btn-outline">
            <CreditCard size={16} />
            <span>Pay Bill</span>
          </Link>
        </div>
      </header>

      {error && <div className="sb-alert error">{error}</div>}
      {loading && <div className="sb-card muted">Loading financial summary…</div>}

      {!loading && (
        <>
          <section className="sb-treasury-hero">
            <div className="sb-net-card">
              <div className="sb-net-top">
                <div>
                  <div className="sb-net-label">Total Net Balance</div>
                  <div className="sb-net-amount">{formatCurrency(totalBalance)}</div>
                </div>
                <span className="sb-pill active" style={{ background: 'rgba(45, 212, 191, 0.16)', color: '#5eead4', borderColor: 'rgba(94, 234, 212, 0.35)' }}>
                  <ShieldCheck size={12} /> Protected
                </span>
              </div>

              <div className="sb-alloc-wrap">
                <div className="sb-alloc-bar" aria-label="Liquidity allocation">
                  <div className="sb-alloc-seg checking" style={{ width: `${checkingPct}%` }} />
                  <div className="sb-alloc-seg savings" style={{ width: `${savingsPct}%` }} />
                </div>
                <div className="sb-alloc-legend">
                  <span>
                    <i className="sb-dot checking" />
                    Checking <strong className="mono">{formatCurrency(checkingTotal)}</strong> ({checkingPct}%)
                  </span>
                  <span>
                    <i className="sb-dot savings" />
                    Savings <strong className="mono">{formatCurrency(savingsTotal)}</strong> ({savingsPct}%)
                  </span>
                </div>
              </div>

              <div className="sb-net-sub">
                {accounts.length} active profile account(s) · Real-time ledger sync via Redis cache-aside
              </div>
            </div>

            <div className="sb-passbook-stack">
              {accounts.slice(0, 2).map((acc) => (
                <div className="sb-passbook" key={acc.id}>
                  <div className="sb-passbook-top">
                    <span className="sb-passbook-type">
                      <Wallet size={14} />
                      {acc.accountType} passbook
                    </span>
                    <span className={`sb-pill ${acc.status}`}>{acc.status}</span>
                  </div>
                  <div className="sb-passbook-num-row">
                    <span className="sb-passbook-num">{acc.accountNumber}</span>
                    <button
                      type="button"
                      className="sb-icon-btn"
                      onClick={() => copyAccountNumber(acc)}
                      title="Copy account number"
                      aria-label={`Copy ${acc.accountNumber}`}
                    >
                      {copiedId === acc.id ? <Check size={13} /> : <Copy size={13} />}
                    </button>
                  </div>
                  <div className="sb-passbook-balance">{formatCurrency(acc.balance, acc.currency)}</div>
                </div>
              ))}
              {accounts.length === 0 && (
                <div className="sb-card">
                  <p className="muted" style={{ margin: '0 0 10px' }}>No accounts opened yet.</p>
                  <Link to="/accounts" className="sb-btn sb-btn-outline sb-btn-sm">
                    Open your first account
                  </Link>
                </div>
              )}
            </div>
          </section>

          <div className="sb-grid-asymmetric">
            <section className="sb-card">
              <div className="sb-card-head">
                <h2>Recent Clearing Activity</h2>
                <Link to="/transfers" className="sb-link" style={{ fontSize: '0.85rem' }}>
                  Full ledger →
                </Link>
              </div>
              {transactions.length === 0 ? (
                <p className="muted">No transactions recorded yet.</p>
              ) : (
                <div className="sb-table-wrap">
                  <table className="sb-table">
                    <thead>
                      <tr>
                        <th>Movement</th>
                        <th>Description</th>
                        <th>Status</th>
                        <th className="right">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {transactions.map((tx) => (
                        <tr key={tx.id}>
                          <td>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600 }} className="cap">
                              {tx.type === 'deposit' ? (
                                <ArrowDownLeft size={14} color="#0f766e" />
                              ) : (
                                <ArrowUpRight size={14} color="#1d4ed8" />
                              )}
                              {tx.type}
                            </span>
                          </td>
                          <td>{tx.description || '—'}</td>
                          <td>
                            <span className={`sb-pill ${tx.status}`}>{tx.status}</span>
                          </td>
                          <td className="right mono" style={{ fontWeight: 600 }}>
                            {formatCurrency(tx.amount, tx.currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="sb-card">
              <div className="sb-card-head">
                <h2>
                  <Bell size={17} /> Security &amp; Alerts
                </h2>
                <span className="mono muted" style={{ fontSize: '0.75rem' }}>LIVE FEED</span>
              </div>
              {notifications.length === 0 ? (
                <p className="muted">No recent notifications.</p>
              ) : (
                <ul className="sb-feed">
                  {notifications.map((n) => (
                    <li key={n.id} className="sb-feed-item">
                      <div className="sb-feed-title">{n.subject}</div>
                      <div className="sb-feed-body">{n.body}</div>
                      <div className="sb-feed-meta">
                        {n.channel.toUpperCase()} · {new Date(n.created_at).toLocaleString()}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}
