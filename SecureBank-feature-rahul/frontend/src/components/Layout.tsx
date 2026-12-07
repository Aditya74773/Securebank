import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import * as Tooltip from '@radix-ui/react-tooltip';
import {
  ArrowLeftRight,
  CreditCard,
  LayoutDashboard,
  Lock,
  LogOut,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function VaultLogo({ dark = false }: { dark?: boolean }) {
  return (
    <svg
      width="32"
      height="32"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={dark ? 'vault-svg dark' : 'vault-svg'}
    >
      <rect width="32" height="32" rx="8" fill={dark ? '#FFFFFF' : '#0B192C'} />
      <path
        d="M9 11.5C9 10.1193 10.1193 9 11.5 9H20.5C21.8807 9 23 10.1193 23 11.5V20.5C23 21.8807 21.8807 23 20.5 23H11.5C10.1193 23 9 21.8807 9 20.5V11.5Z"
        stroke={dark ? '#0B192C' : '#60A5FA'}
        strokeWidth="1.75"
      />
      <circle cx="16" cy="16" r="3" stroke={dark ? '#1D4ED8' : '#FFFFFF'} strokeWidth="1.75" />
      <path d="M16 11V13M16 19V21M11 16H13M19 16H21" stroke={dark ? '#1D4ED8' : '#93C5FD'} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/accounts', label: 'Accounts', icon: Wallet },
    { to: '/transfers', label: 'Transfers', icon: ArrowLeftRight },
    { to: '/payments', label: 'Payments', icon: CreditCard },
    ...(user?.role === 'admin' ? [{ to: '/admin', label: 'Admin Console', icon: ShieldCheck }] : []),
  ];

  function handleLogout() {
    logout();
    navigate('/login');
  }

  return (
    <div className="sb-shell">
      <header className="sb-topbar">
        <div className="sb-topbar-inner">
          <div className="sb-brand-group">
            <VaultLogo />
            <div className="sb-brand-text">
              <span className="sb-brand-title">SecureBank</span>
              <span className="sb-brand-sub">Private &amp; Treasury Clearing</span>
            </div>
          </div>

          <nav className="sb-nav" aria-label="Primary navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.to;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={`sb-nav-link ${isActive ? 'is-active' : ''}`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="sb-nav-indicator"
                      className="sb-nav-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    />
                  )}
                  <Icon size={15} className="sb-nav-icon" />
                  <span className="sb-nav-label">{item.label}</span>
                </NavLink>
              );
            })}
          </nav>

          <div className="sb-user-controls">
            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <div className="sb-gateway-badge">
                  <Lock size={12} />
                  <span>JWT · RBAC</span>
                </div>
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content className="sb-tooltip" sideOffset={6}>
                  Authenticated via NGINX Gateway (:8080) with HS256 JWT
                  <Tooltip.Arrow className="sb-tooltip-arrow" />
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>

            <div className="sb-user-chip">
              <div className="sb-user-avatar" aria-hidden="true">
                {(user?.fullName || 'U').slice(0, 1).toUpperCase()}
              </div>
              <div className="sb-user-details">
                <span className="sb-user-name">{user?.fullName}</span>
                <span className="sb-user-role">{user?.role}</span>
              </div>
            </div>

            <button type="button" className="sb-btn sb-btn-ghost sb-btn-sm" onClick={handleLogout}>
              <LogOut size={15} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="sb-main">
        <motion.div
          key={location.pathname}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2, ease: 'easeOut' }}
          className="sb-container"
        >
          <Outlet />
        </motion.div>
      </main>
    </div>
  );
}
