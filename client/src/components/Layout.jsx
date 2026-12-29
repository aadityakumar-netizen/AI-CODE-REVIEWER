import { useEffect, useState } from 'react';
import { NavLink, Link, useNavigate, useMatch } from 'react-router-dom';

import { checkHealth } from '../services/api';
import { startHealthMonitor } from '../services/healthMonitor';
import { useAuth } from '../context/AuthContext';

import './Layout.css';

function Layout({ children }) {
  const [backendStatus, setBackendStatus] = useState('checking');

  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const reviewRoute = useMatch('/');

  useEffect(() => startHealthMonitor(checkHealth, setBackendStatus), []);

  function handleLogout() {
    logout();
    navigate('/', { replace: true });
  }

  return (
    <div className={reviewRoute ? "layout layout-review" : "layout"}>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand">
            <img src="/favicon.svg" className="brand-logo" alt="" width="30" height="30" />
            <span>AI Code Reviewer</span>
          </Link>

          <div className="topbar-right">
            {isAuthenticated ? (
              <>
                <nav className="nav">
                  <NavLink
                    to="/"
                    end
                    className={({ isActive }) =>
                      isActive
                        ? 'nav-link active'
                        : 'nav-link'
                    }
                  >
                    Review
                  </NavLink>

                  <NavLink
                    to="/dashboard"
                    className={({ isActive }) =>
                      isActive
                        ? 'nav-link active'
                        : 'nav-link'
                    }
                  >
                    Dashboard
                  </NavLink>

                  <NavLink
                    to="/github"
                    className={({ isActive }) =>
                      isActive ? 'nav-link active' : 'nav-link'
                    }
                  >
                    GitHub
                  </NavLink>

                  <NavLink
                    to="/vscode"
                    className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}
                  >
                    VS Code
                  </NavLink>

                  <NavLink
                    to="/history"
                    className={({ isActive }) =>
                      isActive
                        ? 'nav-link active'
                        : 'nav-link'
                    }
                  >
                    History
                  </NavLink>
                </nav>

                <div className="user-menu">
                  <span className="user-email">
                    {user?.email}
                  </span>

                  <button
                    type="button"
                    className="logout-button"
                    onClick={handleLogout}
                  >
                    Logout
                  </button>
                </div>
              </>
            ) : (
              <nav className="auth-nav" aria-label="Guest navigation">
                <Link to="/" className="auth-nav-link">
                  Review
                </Link>
                <NavLink to="/vscode" className={({ isActive }) => isActive ? 'nav-link active' : 'nav-link'}>
                  VS Code
                </NavLink>
                <Link to="/login" className="auth-nav-link">
                  Login
                </Link>

                <Link
                  to="/register"
                  className="auth-nav-button"
                >
                  Register
                </Link>
              </nav>
            )}
          </div>
        </div>
      </header>

      <main className="content">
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
    </div>
  );
}

export default Layout;
