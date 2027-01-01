import { useEffect, useId, useRef, useState } from 'react';
import { NavLink, Link, useNavigate, useLocation } from 'react-router-dom';

import { checkHealth } from '../services/api';
import { startHealthMonitor } from '../services/healthMonitor';
import { useAuth } from '../context/AuthContext';

import './Layout.css';

const PUBLIC_LINKS = [
  { to: '/review', label: 'Review' },
  { to: '/github', label: 'GitHub' },
  { to: '/vscode', label: 'Integrations' },
];
const ACCOUNT_LINKS = [
  { to: '/review', label: 'Review' },
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/history', label: 'History' },
  { to: '/github', label: 'GitHub' },
  { to: '/vscode', label: 'Integrations' },
];

function Navigation({ user, onLogout, authLoading }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const navigationId = useId();
  const headerRef = useRef(null);
  const toggleRef = useRef(null);
  const accountRef = useRef(null);
  const accountSummary = useRef(null);

  useEffect(() => {
    function closeOutside(event) {
      if (accountRef.current?.open && !accountRef.current.contains(event.target)) accountRef.current.open = false;
      if (!headerRef.current?.contains(event.target)) setMenuOpen(false);
    }
    function handleEscape(event) {
      if (event.key !== 'Escape') return;
      if (accountRef.current?.open) {
        accountRef.current.open = false;
        accountSummary.current?.focus();
      } else if (menuOpen) {
        setMenuOpen(false);
        toggleRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  function closeNavigation() {
    setMenuOpen(false);
    if (accountRef.current) accountRef.current.open = false;
  }

  return <header className="topbar" ref={headerRef}>
    <div className="topbar-inner">
      <Link to="/home" className="brand" onClick={closeNavigation}>
        <img src="/favicon.svg" className="brand-logo" alt="" width="30" height="30" />
        <span>AI Code Reviewer</span>
      </Link>
      <button type="button" className="navigation-toggle" ref={toggleRef}
        aria-controls={navigationId} aria-expanded={menuOpen}
        onClick={() => setMenuOpen(open => !open)}>
        <span className={`menu-icon${menuOpen ? ' menu-open' : ''}`} aria-hidden="true"><span/><span/><span/></span>
        {menuOpen ? 'Close' : 'Menu'}
      </button>
      <div id={navigationId} className={`topbar-right${menuOpen ? ' navigation-open' : ''}`}>
        <nav className="nav" aria-label="Main navigation">
          {(user ? ACCOUNT_LINKS : PUBLIC_LINKS).map(({ to, label }) =>
            <NavLink key={to} to={to} end={to === '/'} className="nav-link" onClick={closeNavigation}>{label}</NavLink>
          )}
        </nav>
        {!authLoading && (user ? (
          <details className="account-menu" ref={accountRef}>
            <summary className="account-summary" ref={accountSummary}>
              <span className="account-avatar" aria-hidden="true">{user.email?.[0]?.toUpperCase() || 'A'}</span>
              <span>Account</span><span className="account-chevron" aria-hidden="true">⌄</span>
            </summary>
            <div className="account-dropdown">
              <span className="account-email-label">Signed in as</span>
              <strong className="account-email">{user.email}</strong>
              <button type="button" className="logout-button" onClick={() => { closeNavigation(); onLogout(); }}>Sign out</button>
            </div>
          </details>
        ) : <div className="auth-nav" aria-label="Account">
          <NavLink to="/login" className="auth-nav-link" onClick={closeNavigation}>Login</NavLink>
          <NavLink to="/register" className="auth-nav-button" onClick={closeNavigation}>Register</NavLink>
        </div>)}
      </div>
    </div>
  </header>;
}

function Layout({ children }) {
  const [backendStatus, setBackendStatus] = useState('checking');
  const { user, authLoading, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const widthClass = location.pathname === '/review' ? ' layout-review'
    : ['/history', '/history/compare', '/dashboard', '/github', '/', '/home'].includes(location.pathname) ? ' layout-wide' : '';

  useEffect(() => {
    const titles = { '/': 'AI Code Reviewer', '/home': 'AI Code Reviewer', '/review': 'Review code', '/history': 'Review history', '/history/compare': 'Compare reviews', '/dashboard': 'Developer analytics', '/github': 'GitHub integration', '/vscode': 'VS Code extension', '/login': 'Sign in', '/register': 'Create account' };
    const title = titles[location.pathname] || 'AI Code Reviewer';
    document.title = title === 'AI Code Reviewer' ? title : title + ' | AI Code Reviewer';
    window.scrollTo(0, 0);
  }, [location.pathname]);
  useEffect(() => startHealthMonitor(checkHealth, setBackendStatus), []);

  function handleLogout() {
    logout();
    navigate('/', { replace: true });
  }

  return (
    <div className={`layout${widthClass}`}>
      <a href="#main-content" className="skip-to-content" onClick={event => { event.preventDefault(); document.getElementById("main-content")?.focus(); }}>Skip to content</a>
      <Navigation key={location.pathname + (user ? ':account' : ':guest')} user={user} onLogout={handleLogout} authLoading={authLoading} />

      <main className="content" id="main-content" tabIndex={-1}>
        <div role="status" aria-live="polite" aria-atomic="true">
          {(backendStatus === 'disconnected' || backendStatus === 'reconnecting') && (
            <div className="service-notice">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 8v4m0 4h.01" />
              </svg>
              <div>
                <strong>Service temporarily unavailable</strong>
                <p>{backendStatus === 'reconnecting'
                  ? 'Trying to reconnect…'
                  : "We're having trouble connecting. Please try again shortly."}</p>
              </div>
            </div>
          )}
        </div>
        {children}
      </main>
      <footer className="creator-footer">
        <p>© 2026 AI Code Reviewer · Designed &amp; Developed by <a href="https://aditya-portfolio-six-silk.vercel.app/" target="_blank" rel="noopener noreferrer">Aditya Kumar</a></p>
        <p><a href="/privacy.html">Privacy &amp; data</a> · <a href="https://github.com/aadityakumar-netizen/AI-CODE-REVIEWER/blob/main/SECURITY.md">Security reporting</a></p>
      </footer>
    </div>
  );
}

export default Layout;
