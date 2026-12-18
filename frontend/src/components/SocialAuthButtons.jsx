import { useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';

import { getSupabaseClient, isSupabaseConfigured, redirectBrowser } from '../lib/supabase.js';
import {
  OAUTH_REDIRECT_STORAGE_KEY,
  PROVIDER_LABELS,
  SOCIAL_AUTH_NOT_CONFIGURED_MESSAGE,
  describeOAuthException,
} from '../utils/oauth.js';
import { safeRedirectPath } from '../utils/redirect.js';

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.94-2.9l-3.88-3c-1.07.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.73-4.96H1.26v3.09A12 12 0 0 0 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.2 7.2 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.62H1.26A12 12 0 0 0 0 12c0 1.94.46 3.77 1.26 5.38l4.01-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.76 0 3.34.6 4.59 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.26 6.62l4.01 3.09C6.22 6.86 8.87 4.75 12 4.75z"
      />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <circle cx="12" cy="12" r="12" fill="#1877F2" />
      <path
        fill="#FFFFFF"
        d="M16.04 15.47l.53-3.47h-3.33V9.75c0-.95.46-1.87 1.96-1.87h1.51V4.93s-1.37-.23-2.68-.23c-2.74 0-4.53 1.66-4.53 4.66V12H6.55v3.47h2.95v8.39a11.8 11.8 0 0 0 3.74 0v-8.39h2.8z"
      />
    </svg>
  );
}

function AppleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="currentColor"
        d="M16.37 12.72c-.03-2.8 2.28-4.14 2.39-4.21-1.31-1.92-3.33-2.18-4.05-2.22-1.71-.17-3.35 1.01-4.22 1.01-.87 0-2.2-.98-3.63-.95-1.86.03-3.58 1.08-4.54 2.76-1.94 3.37-.5 8.35 1.4 11.09.93 1.34 2.02 2.85 3.47 2.8 1.39-.06 1.92-.9 3.6-.9 1.68 0 2.16.9 3.63.87 1.5-.02 2.45-1.36 3.37-2.71 1.06-1.55 1.5-3.05 1.52-3.13-.03-.01-2.92-1.12-2.94-4.41z"
      />
      <path
        fill="currentColor"
        d="M13.75 4.44c.76-.92 1.27-2.2 1.13-3.47-1.1.04-2.42.73-3.21 1.65-.71.82-1.33 2.13-1.16 3.38 1.22.1 2.47-.62 3.24-1.56z"
      />
    </svg>
  );
}

const PROVIDERS = [
  { id: 'google', label: 'Continue with Google', icon: <GoogleIcon /> },
  { id: 'facebook', label: 'Continue with Facebook', icon: <FacebookIcon /> },
  { id: 'apple', label: 'Continue with Apple', icon: <AppleIcon /> },
];

export default function SocialAuthButtons({ disabled = false, onPendingChange, redirectTo = '' }) {
  const location = useLocation();
  const [pending, setPending] = useState(null);
  const [error, setError] = useState('');
  const lockRef = useRef(false);

  const targetPath = safeRedirectPath(
    redirectTo || location.state?.from || '/',
    '/',
  );

  function setBusy(providerId) {
    setPending(providerId);
    onPendingChange?.(Boolean(providerId));
  }

  async function startSignIn(provider) {
    if (lockRef.current) return;
    lockRef.current = true;
    setError('');

    const supabase = getSupabaseClient();
    if (!supabase || !isSupabaseConfigured()) {
      lockRef.current = false;
      setError(SOCIAL_AUTH_NOT_CONFIGURED_MESSAGE);
      return;
    }

    setBusy(provider);

    try {
      if (targetPath !== '/') {
        try {
          window.sessionStorage.setItem(OAUTH_REDIRECT_STORAGE_KEY, targetPath);
        } catch {
          // Storage can be disabled; the callback safely falls back to /.
        }
      }

      const { data, error: oauthError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          skipBrowserRedirect: true,
        },
      });

      if (oauthError) throw oauthError;
      if (!data?.url) throw new Error('The sign-in provider did not return a redirect URL.');

      redirectBrowser(data.url);
    } catch (err) {
      lockRef.current = false;
      setBusy(null);
      setError(describeOAuthException(err, `Could not start ${PROVIDER_LABELS[provider]} sign-in. Please try again.`));
    }
  }

  return (
    <div className="social-auth" aria-label="Social sign in">
      <div className="social-auth__buttons">
        {PROVIDERS.map((provider) => {
          const isBusy = pending === provider.id;
          const isDisabled = disabled || Boolean(pending);
          return (
            <button
              key={provider.id}
              type="button"
              className={`social-auth__button social-auth__button--${provider.id}`}
              onClick={() => startSignIn(provider.id)}
              disabled={isDisabled}
              aria-busy={isBusy}
              aria-label={isBusy ? `Connecting to ${PROVIDER_LABELS[provider.id]}…` : provider.label}
            >
              <span className="social-auth__icon" aria-hidden="true">
                {isBusy ? <span className="social-auth__spinner" /> : provider.icon}
              </span>
              <span>{isBusy ? `Connecting to ${PROVIDER_LABELS[provider.id]}…` : provider.label}</span>
            </button>
          );
        })}
      </div>
      {error && (
        <p className="alert social-auth__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
