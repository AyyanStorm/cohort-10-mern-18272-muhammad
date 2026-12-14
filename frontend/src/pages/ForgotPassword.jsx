import { useState } from 'react';
import { Link } from 'react-router-dom';

import { forgotPasswordRequest } from '../api/auth.js';
import { getErrorMessage } from '../utils/errors.js';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');

    try {
      await forgotPasswordRequest(email.trim());
      // The server answers the same way for every address, so the UI must not
      // claim the account exists either.
      setSent(true);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not send the reset email'));
    } finally {
      setSubmitting(false);
    }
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
        <h1>Forgot your password?</h1>

        {sent ? (
          <>
            <p className="muted">
              If an account exists for that email, we&apos;ve sent a reset link. It is valid for 30
              minutes.
            </p>
            <p className="muted auth-switch">
              <Link to="/login">Back to log in</Link>
            </p>
          </>
        ) : (
          <>
            <p className="muted">Enter your email and we will send you a reset link.</p>

            <form onSubmit={handleSubmit} noValidate>
              <label htmlFor="email">Email</label>
              <input
                id="email"
                name="email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />

              {error && (
                <p className="alert" role="alert">
                  {error}
                </p>
              )}

              <button type="submit" disabled={submitting}>
                {submitting ? 'Sending…' : 'Send reset link'}
              </button>
            </form>

            <p className="muted auth-switch">
              <Link to="/login">Back to log in</Link>
            </p>
          </>
        )}
      </section>
    </main>
  );
}
