import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Lock } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { VaultLogo } from '../components/Layout';

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const user = await login(email, password);
      toast.success(`Signed in as ${user.fullName}`);
      navigate(user.role === 'admin' ? '/admin' : '/dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  }

  function fillDemo(demoEmail: string, demoPassword: string, label: string) {
    setEmail(demoEmail);
    setPassword(demoPassword);
    toast.info(`Loaded ${label} credentials`);
  }

  return (
    <div className="sb-auth-shell">
      <aside className="sb-auth-showcase">
        <div className="sb-brand-group">
          <VaultLogo dark />
          <div className="sb-brand-text">
            <span className="sb-brand-title" style={{ color: '#fff' }}>SecureBank</span>
            <span className="sb-brand-sub" style={{ color: '#93c5fd' }}>Cloud-Native Banking Core</span>
          </div>
        </div>

        <div className="sb-auth-hero">
          <div className="sb-eyebrow" style={{ color: '#93c5fd' }}>Zero-Trust Clearing Architecture</div>
          <h2>Institutional controls for everyday digital banking.</h2>
          <p>
            Every account action routes through the NGINX edge gateway into isolated Node.js microservices
            backed by PostgreSQL row locking, Redis cache-aside, and real-time fraud scoring.
          </p>

          <div className="sb-arch-list">
            <div className="sb-arch-item">
              <strong>NGINX Edge Gateway</strong>
              <span>30 req/s rate limit &amp; security headers on :8080</span>
            </div>
            <div className="sb-arch-item">
              <strong>HS256 JWT + RBAC</strong>
              <span>Strict customer vs. admin route isolation</span>
            </div>
            <div className="sb-arch-item">
              <strong>Idempotent Transfers</strong>
              <span>Deduplication keys &amp; deterministic row locks</span>
            </div>
            <div className="sb-arch-item">
              <strong>Real-Time Fraud Engine</strong>
              <span>Velocity &amp; amount scoring before ledger commit</span>
            </div>
          </div>
        </div>

        <div className="mono" style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
          GATEWAY: http://localhost:8080 · 7 MICROSERVICES · POSTGRES 16 + REDIS 7
        </div>
      </aside>

      <main className="sb-auth-panel">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="sb-auth-card"
        >
          <div className="sb-auth-head">
            <div className="sb-eyebrow">Portal Access</div>
            <h1>Sign in to SecureBank</h1>
            <p>Enter your credentials or select a pre-seeded demo profile below.</p>
          </div>

          {error && <div className="sb-alert error" style={{ marginBottom: 14 }}>{error}</div>}

          <form onSubmit={handleSubmit} className="sb-form-stack">
            <label className="sb-field">
              <span className="sb-field-label">Email Address</span>
              <input
                className="sb-input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="alice@securebank.local"
              />
            </label>
            <label className="sb-field">
              <span className="sb-field-label">Password</span>
              <input
                className="sb-input"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </label>
            <button type="submit" className="sb-btn sb-btn-primary sb-btn-full" disabled={submitting}>
              <Lock size={15} />
              <span>{submitting ? 'Verifying session…' : 'Sign In'}</span>
            </button>
          </form>

          <div className="sb-demo-box">
            <div className="sb-demo-label">Synthetic Demo Accounts</div>
            <div className="sb-demo-grid">
              <button
                type="button"
                className="sb-btn sb-btn-outline sb-btn-sm"
                onClick={() => fillDemo('alice@securebank.local', 'CustomerPass123!', 'Customer (Alice)')}
              >
                Customer (Alice)
              </button>
              <button
                type="button"
                className="sb-btn sb-btn-outline sb-btn-sm"
                onClick={() => fillDemo('admin@securebank.local', 'AdminPass123!', 'Administrator')}
              >
                Administrator
              </button>
            </div>
          </div>

          <p className="sb-auth-foot">
            New to SecureBank? <Link to="/register" className="sb-link">Create a customer account</Link>
          </p>
        </motion.div>
      </main>
    </div>
  );
}
