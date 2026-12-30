import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authDestination } from '../utils/githubInput';
import './AuthPage.css';

function RegisterPage() {
  const { register, isAuthenticated } = useAuth();

  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [status, setStatus] = useState('idle');
  const [error, setError] = useState('');

  const destination = authDestination(location.state?.from);
  if (isAuthenticated) {
    return <Navigate to={destination} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setError('');

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      setStatus('error');
      return;
    }

    if ([...password].length < 15 || new TextEncoder().encode(password).length > 72) {
      setError('Choose at least 15 characters (maximum 72 UTF-8 bytes).');
      setStatus('error');
      return;
    }

    setStatus('loading');

    try {
      await register(email.trim(), password);
      navigate(destination, { replace: true });
    } catch (err) {
      setError(err.message);
      setStatus('error');
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-header">
          <p className="auth-eyebrow">AI Code Reviewer</p>

          <h1>Create your account</h1>

          <p>
            Create an account to save and manage your code reviews.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="auth-form">
          <label className="auth-field">
            <span>Email</span>

            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              maxLength={254}
              required
            />
          </label>

          <label className="auth-field">
            <span>Password</span>

            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="At least 15 characters"
              autoComplete="new-password"
              minLength={15}
              maxLength={72}
              required
            />
          </label>

          <label className="auth-field">
            <span>Confirm password</span>

            <input
              type="password"
              value={confirmPassword}
              onChange={(event) =>
                setConfirmPassword(event.target.value)
              }
              placeholder="Enter password again"
              autoComplete="new-password"
              minLength={15}
              required
            />
          </label>

          {status === 'error' && (
            <p className="auth-error">{error}</p>
          )}

          <button
            type="submit"
            className="auth-button"
            disabled={status === 'loading'}
          >
            {status === 'loading'
              ? 'Creating account...'
              : 'Create Account'}
          </button>
        </form>

        <p className="auth-switch">
          Already have an account?{' '}
          <Link to="/login" state={{ from: destination }}>Sign in</Link>
        </p>
        <p className="auth-switch"><Link to="/review">Try a guest review</Link></p>
      </div>
    </div>
  );
}

export default RegisterPage;