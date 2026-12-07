import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../context/AuthContext';
import { VaultLogo } from '../components/Layout';

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await register({ fullName, email, phone, password });
      toast.success('Profile created. Welcome to SecureBank.');
      navigate('/dashboard');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Registration failed';
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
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
          <div className="sb-eyebrow" style={{ color: '#93c5fd' }}>Instant Onboarding</div>
          <h2>Open a verified customer profile in seconds.</h2>
          <p>
            Passwords are hashed with bcrypt, sessions issue scoped JWT credentials, and every new
            checking or savings ledger is protected by real-time fraud evaluation.
          </p>
        </div>

        <div className="mono" style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
          AUTH SERVICE (:3001) · BCRYPT · JWT HS256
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
            <div className="sb-eyebrow">New Customer</div>
            <h1>Open your SecureBank profile</h1>
            <p>Start with instant account provisioning &amp; real-time fraud protection.</p>
          </div>

          {error && <div className="sb-alert error" style={{ marginBottom: 14 }}>{error}</div>}

          <form onSubmit={handleSubmit} className="sb-form-stack">
            <label className="sb-field">
              <span className="sb-field-label">Full Name</span>
              <input
                className="sb-input"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jane Doe"
              />
            </label>
            <label className="sb-field">
              <span className="sb-field-label">Email Address</span>
              <input
                className="sb-input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jane@example.com"
              />
            </label>
            <label className="sb-field">
              <span className="sb-field-label">Phone (optional)</span>
              <input
                className="sb-input"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1-555-0199"
              />
            </label>
            <label className="sb-field">
              <span className="sb-field-label">Password (min 8 characters)</span>
              <input
                className="sb-input"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </label>
            <button type="submit" className="sb-btn sb-btn-primary sb-btn-full" disabled={submitting}>
              <UserPlus size={15} />
              <span>{submitting ? 'Creating account…' : 'Create Account'}</span>
            </button>
          </form>

          <p className="sb-auth-foot">
            Already registered? <Link to="/login" className="sb-link">Sign in</Link>
          </p>
        </motion.div>
      </main>
    </div>
  );
}
