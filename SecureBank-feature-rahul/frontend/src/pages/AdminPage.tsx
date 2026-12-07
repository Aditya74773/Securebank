import { useEffect, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { Check, FileText, ShieldAlert, Users, X } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, formatCurrency } from '../api/client';
import type { AdminSummary, AdminUser, AuditLog, FraudAlert } from '../types';

export function AdminPage() {
  const [summary, setSummary] = useState<AdminSummary | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [alerts, setAlerts] = useState<FraudAlert[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function loadAll() {
    const [sumRes, usrRes, alertRes, auditRes] = await Promise.all([
      apiRequest<{ summary: AdminSummary }>('/api/admin/summary'),
      apiRequest<{ users: AdminUser[] }>('/api/admin/users'),
      apiRequest<{ alerts: FraudAlert[] }>('/api/fraud/alerts'),
      apiRequest<{ auditLogs: AuditLog[] }>('/api/admin/audit?limit=30'),
    ]);
    setSummary(sumRes.summary);
    setUsers(usrRes.users);
    setAlerts(alertRes.alerts);
    setAuditLogs(auditRes.auditLogs);
  }

  useEffect(() => {
    loadAll().catch((err) => setError(err instanceof Error ? err.message : 'Admin load failed'));
  }, []);

  async function reviewAlert(id: string, status: 'approved' | 'blocked') {
    setError('');
    setMessage('');
    try {
      await apiRequest(`/api/fraud/alerts/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      const msg = `Fraud alert marked ${status}.`;
      setMessage(msg);
      toast.success(msg);
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update alert';
      setError(msg);
      toast.error(msg);
    }
  }

  async function toggleUserActive(u: AdminUser) {
    setError('');
    setMessage('');
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !u.isActive }),
      });
      const msg = `User ${u.email} ${u.isActive ? 'disabled' : 'enabled'}.`;
      setMessage(msg);
      toast.success(msg);
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update user';
      setError(msg);
      toast.error(msg);
    }
  }

  return (
    <>
      <header className="sb-page-head">
        <div>
          <div className="sb-eyebrow">Compliance &amp; Platform Governance</div>
          <h1>Administration &amp; Fraud Operations</h1>
          <p>Platform liquidity telemetry, fraud alert triage, user controls, and immutable audit logs.</p>
        </div>
      </header>

      {error && <div className="sb-alert error">{error}</div>}
      {message && <div className="sb-alert success">{message}</div>}

      {summary && (
        <section className="sb-grid-3">
          <div className="sb-stat-card" style={{ background: 'var(--ink)', color: '#fff', borderColor: 'var(--ink)' }}>
            <div className="sb-stat-label" style={{ color: '#93c5fd' }}>Platform Liquidity</div>
            <div className="sb-stat-val" style={{ color: '#fff' }}>{formatCurrency(summary.totalBalance)}</div>
            <div className="sb-stat-meta" style={{ color: '#cbd5e1' }}>
              {summary.accountsCount} accounts · {summary.usersCount} registered users
            </div>
          </div>
          <div className="sb-stat-card">
            <div className="sb-stat-label">Cleared Activity</div>
            <div className="sb-stat-val">{summary.transactionsCount + summary.paymentsCount}</div>
            <div className="sb-stat-meta">
              {summary.transactionsCount} transfers · {summary.paymentsCount} payments
            </div>
          </div>
          <div className="sb-stat-card">
            <div className="sb-stat-label">Open Fraud Alerts</div>
            <div className="sb-stat-val" style={{ color: summary.openFraudAlerts > 0 ? 'var(--amber)' : 'var(--teal)' }}>
              {summary.openFraudAlerts}
            </div>
            <div className="sb-stat-meta">Pending compliance triage</div>
          </div>
        </section>
      )}

      <Tabs.Root defaultValue="fraud">
        <Tabs.List className="sb-tabs-list" aria-label="Operations sections">
          <Tabs.Trigger value="fraud" className="sb-tab-trigger">
            <ShieldAlert size={15} />
            <span>Fraud Triage</span>
            <span className="sb-tab-count">{alerts.length}</span>
          </Tabs.Trigger>
          <Tabs.Trigger value="users" className="sb-tab-trigger">
            <Users size={15} />
            <span>Users</span>
            <span className="sb-tab-count">{users.length}</span>
          </Tabs.Trigger>
          <Tabs.Trigger value="audit" className="sb-tab-trigger">
            <FileText size={15} />
            <span>Audit Trail</span>
            <span className="sb-tab-count">{auditLogs.length}</span>
          </Tabs.Trigger>
        </Tabs.List>

        <Tabs.Content value="fraud">
          <section className="sb-card">
            <div className="sb-card-head">
              <h2><ShieldAlert size={17} /> Fraud Alerts Queue</h2>
            </div>
            {alerts.length === 0 ? (
              <p className="muted">No fraud alerts recorded.</p>
            ) : (
              <div className="sb-table-wrap">
                <table className="sb-table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Amount</th>
                      <th>Risk Score</th>
                      <th>Reasons</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alerts.map((a) => (
                      <tr key={a.id}>
                        <td>{a.userEmail}</td>
                        <td className="mono">{formatCurrency(a.amount)}</td>
                        <td className="mono">{a.riskScore}/100</td>
                        <td>{Array.isArray(a.reasons) ? a.reasons.join(', ') : ''}</td>
                        <td><span className={`sb-pill ${a.status}`}>{a.status}</span></td>
                        <td>
                          {a.status === 'open' ? (
                            <div className="sb-btn-row">
                              <button type="button" className="sb-btn sb-btn-sm sb-btn-primary" onClick={() => reviewAlert(a.id, 'approved')}>
                                <Check size={14} /> Approve
                              </button>
                              <button type="button" className="sb-btn sb-btn-sm sb-btn-danger" onClick={() => reviewAlert(a.id, 'blocked')}>
                                <X size={14} /> Block
                              </button>
                            </div>
                          ) : (
                            <span className="muted">Reviewed</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </Tabs.Content>

        <Tabs.Content value="users">
          <section className="sb-card">
            <div className="sb-card-head">
              <h2><Users size={17} /> User Directory</h2>
            </div>
            <div className="sb-table-wrap">
              <table className="sb-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Accounts</th>
                    <th>Total Balance</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td style={{ fontWeight: 600 }}>{u.fullName}</td>
                      <td>{u.email}</td>
                      <td><span className="sb-pill allow">{u.role}</span></td>
                      <td className="mono">{u.accountCount}</td>
                      <td className="mono">{formatCurrency(u.totalBalance)}</td>
                      <td>
                        <span className={`sb-pill ${u.isActive ? 'active' : 'frozen'}`}>
                          {u.isActive ? 'active' : 'disabled'}
                        </span>
                      </td>
                      <td>
                        <button type="button" className="sb-btn sb-btn-sm sb-btn-outline" onClick={() => toggleUserActive(u)}>
                          {u.isActive ? 'Disable' : 'Enable'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </Tabs.Content>

        <Tabs.Content value="audit">
          <section className="sb-card">
            <div className="sb-card-head">
              <h2><FileText size={17} /> Audit Trail</h2>
            </div>
            <div className="sb-table-wrap">
              <table className="sb-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Resource</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td>{new Date(log.createdAt).toLocaleString()}</td>
                      <td>{log.actorEmail || 'system'}</td>
                      <td className="mono">{log.action}</td>
                      <td className="mono">{log.resourceType} {log.resourceId ? `(${log.resourceId.slice(0, 8)})` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </Tabs.Content>
      </Tabs.Root>
    </>
  );
}
