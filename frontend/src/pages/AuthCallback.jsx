import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import Logo from '../components/Logo.jsx';
import { fetchMe } from '../api/users.js';
import { useAuth } from '../context/AuthContext.jsx';
import { getSupabaseClient } from '../lib/supabase.js';
import {
  OAUTH_REDIRECT_STORAGE_KEY,
  SOCIAL_AUTH_NOT_CONFIGURED_MESSAGE,
  describeOAuthError,
  describeOAuthException,
} from '../utils/oauth.js';
import { buildNativeRelayUrl } from '../utils/nativeOAuth.js';
import { isNativeShell } from '../utils/nativePlatform.js';
import { hardRedirect, safeRedirectPath } from '../utils/redirect.js';

function callbackParams() {
  const query = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  return new URLSearchParams([...query.entries(), ...hash.entries()]);
}

async function completeOAuthCallback(loginWithSupabase) {
  const params = callbackParams();

  if (params.get('error') || params.get('error_code')) {
    const error = new Error(describeOAuthError(params));
    error.userMessage = error.message;
    throw error;
  }

  const code = params.get('code');
  if (!code) {
    const error = new Error('This sign-in link is missing its authorization code. Please start again.');
    error.userMessage = error.message;
    throw error;
  }

  const supabase = getSupabaseClient();
  if (!supabase) {
    const error = new Error(SOCIAL_AUTH_NOT_CONFIGURED_MESSAGE);
    error.userMessage = error.message;
    throw error;
  }

  const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) throw exchangeError;

  const accessToken = data?.session?.access_token;
  if (!accessToken) {
    const error = new Error('Sign in could not be completed. Please try again.');
    error.userMessage = error.message;
    throw error;
  }

  await loginWithSupabase(accessToken);

  // The app now owns an httpOnly session cookie; clear the temporary Supabase
  // browser session best-effort without delaying the redirect.
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Clearing the local bridge session is best-effort.
  }

  let stored = null;
  try {
    stored = window.sessionStorage.getItem(OAUTH_REDIRECT_STORAGE_KEY);
    window.sessionStorage.removeItem(OAUTH_REDIRECT_STORAGE_KEY);
  } catch {
    stored = null;
  }
  return safeRedirectPath(stored, '/');
}

export default function AuthCallback() {
  const { loginWithSupabase } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const workRef = useRef(null);
  const relayUrl =
    callbackParams().get('native') === '1' && !isNativeShell()
      ? buildNativeRelayUrl(window.location.search)
      : '';

  useEffect(() => {
    let active = true;

    if (relayUrl) {
      hardRedirect(relayUrl);
      return undefined;
    }

    if (!workRef.current) {
      workRef.current = completeOAuthCallback(loginWithSupabase);
    }

    workRef.current
      .then((target) => {
        if (!active) return;
        try {
          navigate(target, { replace: true });
        } catch {
          hardRedirect(target);
        }
      })
      .catch(async (err) => {
        if (!active) return;
        // A retried/expired callback URL can fail even though the session
        // cookie was already issued. Treat a live session as success and
        // send the user straight into the app.
        try {
          await fetchMe();
          if (active) hardRedirect('/');
        } catch {
          if (active) {
            setError(
              describeOAuthException(
                err,
                'Sign in could not be completed. Please try again.',
              ),
            );
          }
        }
      });

    return () => {
      active = false;
    };
  }, [loginWithSupabase, navigate, relayUrl]);

  return (
    <main className="auth-shell">
      <section className="card auth-card auth-callback-card">
        <Logo className="brand" />
        {relayUrl ? (
          <>
            <h1>
              Returning to <em className="heading-accent">MemoSpace</em>
            </h1>
            <p className="muted">Finish signing in inside the MemoSpace app.</p>
            <a className="btn btn--primary" href={relayUrl}>
              Open MemoSpace
            </a>
          </>
        ) : error ? (
          <>
            <h1>
              Sign in <em className="heading-accent">failed</em>
            </h1>
            <p className="alert" role="alert">
              {error}
            </p>
            <p className="muted auth-switch">
              <Link to="/login">Back to log in</Link>
            </p>
            <p className="muted auth-switch">
              <Link to="/signup">Create an account</Link>
            </p>
          </>
        ) : (
          <>
            <h1>
              Signing you <em className="heading-accent">in</em>
            </h1>
            <div className="auth-callback__loading" role="status" aria-live="polite">
              <span className="social-auth__spinner" aria-hidden="true" />
              <p className="muted">Completing secure sign in…</p>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
