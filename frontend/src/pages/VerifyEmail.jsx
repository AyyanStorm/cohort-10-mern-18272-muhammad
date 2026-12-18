import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { verifyEmailRequest } from '../api/auth.js';
import Logo from '../components/Logo.jsx';
import { getErrorMessage } from '../utils/errors.js';

export default function VerifyEmail() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [status, setStatus] = useState(token ? 'verifying' : 'error');
  const [message, setMessage] = useState(
    token ? '' : 'This page needs a verification token. Open the link from your email.',
  );
  const startedRef = useRef(false);

  useEffect(() => {
    if (!token || startedRef.current) return;
    startedRef.current = true;
    let active = true;

    (async () => {
      try {
        const data = await verifyEmailRequest(token);
        if (active) {
          setMessage(data?.message || 'Email verified. You can log in now.');
          setStatus('success');
        }
      } catch (err) {
        if (active) {
          setMessage(getErrorMessage(err, 'Could not verify that email link'));
          setStatus('error');
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [token]);

  return (
    <main className="auth-shell">
      <section className="card auth-card">
        <Logo className="brand" />
        {status === 'verifying' && (
          <>
            <h1>
              Verifying your <em className="heading-accent">email</em>
            </h1>
            <div className="auth-callback__loading" role="status" aria-live="polite">
              <span className="social-auth__spinner" aria-hidden="true" />
              <p className="muted">Checking your verification link…</p>
            </div>
          </>
        )}

        {status === 'success' && (
          <>
            <h1>
              Email <em className="heading-accent">verified</em>
            </h1>
            <p className="notice" role="status">
              {message}
            </p>
            <p className="muted auth-switch">
              <Link to="/login">Log in</Link>
            </p>
          </>
        )}

        {status === 'error' && (
          <>
            <h1>
              Verification <em className="heading-accent">failed</em>
            </h1>
            <p className="alert" role="alert">
              {message}
            </p>
            <p className="muted auth-switch">
              <Link to="/login">Back to log in</Link>
            </p>
          </>
        )}
      </section>
    </main>
  );
}
