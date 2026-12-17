import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';

import { resetPasswordRequest } from '../api/auth.js';
import { getErrorMessage } from '../utils/errors.js';
import Logo from '../components/Logo.jsx';

// The backend uses one code for expired, unknown and already-used links.
const EXPIRED_LINK_MESSAGE = 'This reset link has expired. Request a new one.';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token') || '';

  const [form, setForm] = useState({ password: '', confirm: '' });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (form.password.length < 8) {
      setError('Choose a password with at least 8 characters.');
      return;
    }
    if (form.password !== form.confirm) {
      setError('The two passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await resetPasswordRequest({ token, password: form.password });
      // The login page reads this state and shows the "Password updated" notice.
      navigate('/login', { replace: true, state: { notice: 'Password updated' } });
    } catch (err) {
      const code = err?.response?.data?.error?.code;
      if (code === 'INVALID_RESET_TOKEN') {
        setError(EXPIRED_LINK_MESSAGE);
      } else {
        setError(getErrorMessage(err, 'Could not reset your password'));
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!token) {
    return (
      <main className="auth-shell">
        <section className="card auth-card">
          <Logo className="brand" />
          <h1>
            Reset link <em className="heading-accent">missing</em>
          </h1>
          <p className="alert" role="alert">
            This page needs a reset token. Open the link from your email, or request a new one.
          </p>
          <p className="muted auth-switch">
            <Link to="/forgot">Request a new link</Link>
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="auth-shell">
      <section className="card auth-card">
        <Logo className="brand" />
        <h1>
          Choose a new <em className="heading-accent">password</em>
        </h1>
        <p className="muted">The link works once and expires 30 minutes after it was sent.</p>

        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="password">New password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            value={form.password}
            onChange={updateField}
            required
          />

          <label htmlFor="confirm">Confirm new password</label>
          <input
            id="confirm"
            name="confirm"
            type="password"
            autoComplete="new-password"
            value={form.confirm}
            onChange={updateField}
            required
          />

          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={submitting}>
            {submitting ? 'Saving…' : 'Set new password'}
          </button>
        </form>

        <p className="muted auth-switch">
          Link expired? <Link to="/forgot">Request a new one</Link>
        </p>
      </section>
    </main>
  );
}
