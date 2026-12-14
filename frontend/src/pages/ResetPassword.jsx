import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { resetPasswordRequest } from '../api/auth.js';
import { getErrorMessage } from '../utils/errors.js';

export default function ResetPassword() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';

  const [form, setForm] = useState({ password: '', confirm: '' });
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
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
      setDone(true);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not reset your password'));
    } finally {
      setSubmitting(false);
    }
  }

  if (!token) {
    return (
      <main className="auth-shell">
        <section className="card auth-card">
          <h1>Reset link missing</h1>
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
        <p className="brand">
          <span className="brand__mark" aria-hidden="true">
            N
          </span>
          Notes
        </p>
        <h1>Choose a new password</h1>

        {done ? (
          <>
            <p className="muted">Your password is updated. Every other session has been signed out.</p>
            <p className="muted auth-switch">
              <Link to="/login">Log in with the new password</Link>
            </p>
          </>
        ) : (
          <>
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
              Link expired? <Link to="/forgot">Request another one</Link>
            </p>
          </>
        )}
      </section>
    </main>
  );
}
