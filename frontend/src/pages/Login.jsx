import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage } from '../utils/errors.js';
import Logo from '../components/Logo.jsx';
import SocialAuthButtons from '../components/SocialAuthButtons.jsx';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [blocked, setBlocked] = useState(null);
  const [socialBusy, setSocialBusy] = useState(false);

  const redirectTo = location.state?.from || '/';
  const notice = location.state?.notice || '';

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      await login({ email: form.email.trim(), password: form.password });
      toast.success('Welcome back');
      navigate(redirectTo, { replace: true });
    } catch (err) {
      const payload = err?.response?.data?.error;
      const message = getErrorMessage(err, 'Could not log in');
      if (payload?.code === 'ACCOUNT_SUSPENDED' || payload?.code === 'ACCOUNT_DELETED') {
        setBlocked({ code: payload.code, message });
        setError('');
      } else {
        setError(message);
        toast.error(message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="card auth-card">
        <Logo className="brand" />
        <h1>
          Welcome <em className="heading-accent">back</em>
        </h1>
        <p className="muted">Log in to your MemoSpace.</p>
        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}

        {blocked ? (
          <div className="auth-suspended" role="alert">
            <h2>{blocked.code === 'ACCOUNT_SUSPENDED' ? 'Account suspended' : 'Account unavailable'}</h2>
            <p>{blocked.message}</p>
            <button type="button" className="ghost" onClick={() => setBlocked(null)}>Use another account</button>
          </div>
        ) : (
          <>
            <SocialAuthButtons
              disabled={submitting}
              onPendingChange={setSocialBusy}
              redirectTo={redirectTo}
            />
            <div className="auth-divider" role="separator" aria-label="Or continue with email">
              <span>or continue with email</span>
            </div>

        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="email">Email</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            value={form.email}
            onChange={updateField}
            required
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={form.password}
            onChange={updateField}
            required
          />

          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting || socialBusy}>
            {submitting ? 'Logging in…' : 'Log in'}
          </button>
        </form>
          </>
        )}

        <p className="muted auth-switch">
          <Link to="/forgot">Forgot password?</Link>
        </p>

        <p className="muted auth-switch">
          New here? <Link to="/signup">Create an account</Link>
        </p>
      </section>
    </main>
  );
}
