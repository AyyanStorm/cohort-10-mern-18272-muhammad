import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import {
  loginRequest,
  logoutRequest,
  signupRequest,
  supabaseLoginRequest,
  verifyTwoFactorLoginRequest,
} from '../api/auth.js';
import { fetchMe, updateMe } from '../api/users.js';
import { applyAppearanceForUser, resetAppearance } from '../utils/appearance.js';
import { isNetworkError } from '../utils/offlineSync.js';
import {
  cacheUser,
  clearExplicitLogout,
  clearOfflineData,
  getCachedUser,
  isExplicitlyLoggedOut,
  markExplicitLogout,
} from '../utils/offlineStore.js';

const AuthContext = createContext(null);

// Tabs of this app share one session cookie, so when one tab logs out the others
// must drop their in-memory user too (protected routes then redirect to /login).
export const AUTH_CHANNEL_NAME = 'notes-auth';
export const LOGOUT_MESSAGE = { type: 'logout' };

const LOGOUT_CLEANUP_TIMEOUT_MS = 4000;

function isBrowserOnline() {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const channelRef = useRef(null);
  const sessionEpochRef = useRef(0);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;

    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channelRef.current = channel;
    channel.onmessage = (event) => {
      if (event?.data?.type === 'logout') {
        // Another tab logged out: forget the user here so protected screens
        // redirect to /login instead of showing a dead session.
        sessionEpochRef.current += 1;
        markExplicitLogout();
        clearOfflineData();
        resetAppearance();
        setUser(null);
      }
    };

    return () => {
      channel.onmessage = null;
      channel.close();
      channelRef.current = null;
    };
  }, []);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        if (isExplicitlyLoggedOut()) {
          clearOfflineData();
          resetAppearance();
          if (isBrowserOnline()) {
            await logoutRequest({ timeout: LOGOUT_CLEANUP_TIMEOUT_MS }).catch(() => {});
          }
          return;
        }

        const cached = getCachedUser();
        if (!isBrowserOnline()) {
          if (cached) {
            applyAppearanceForUser(cached.id);
            setUser(cached);
          } else {
            clearOfflineData();
            resetAppearance();
          }
          return;
        }

        try {
          const me = await fetchMe();
          if (active) {
            cacheUser(me);
            applyAppearanceForUser(me.id);
            setUser(me);
          }
        } catch (err) {
          // With no network but a previously signed-in user snapshot, keep the
          // user signed in offline against the local note cache. A real 401 or
          // any other server rejection still signs out and clears cached data.
          if (active && isNetworkError(err) && cached) {
            applyAppearanceForUser(cached.id);
            setUser(cached);
          } else if (active) {
            clearOfflineData();
            resetAppearance();
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleOnline = async () => {
      if (isExplicitlyLoggedOut() || !getCachedUser()) return;
      const epoch = sessionEpochRef.current;
      try {
        const me = await fetchMe();
        if (epoch !== sessionEpochRef.current || isExplicitlyLoggedOut()) return;
        cacheUser(me);
        applyAppearanceForUser(me.id);
        setUser(me);
      } catch (err) {
        if (epoch !== sessionEpochRef.current || isExplicitlyLoggedOut()) return;
        if (!isNetworkError(err)) {
          clearOfflineData();
          resetAppearance();
          setUser(null);
        }
      }
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  const rememberSignedInUser = useCallback((nextUser) => {
    const previous = getCachedUser();
    if (previous && nextUser && String(previous.id) !== String(nextUser.id)) {
      clearOfflineData();
    }
    sessionEpochRef.current += 1;
    clearExplicitLogout();
    cacheUser(nextUser);
    applyAppearanceForUser(nextUser.id);
    setUser(nextUser);
  }, []);

  const login = useCallback(async (credentials) => {
    const data = await loginRequest(credentials);
    if (data?.requiresTwoFactor) {
      // No session exists yet; the login screen hands the challenge token back
      // to /auth/login/2fa with a TOTP or backup code.
      return { requiresTwoFactor: true, challengeToken: data.challengeToken };
    }
    rememberSignedInUser(data.user);
    return data.user;
  }, [rememberSignedInUser]);

  const completeTwoFactorLogin = useCallback(async ({ challengeToken, code }) => {
    const data = await verifyTwoFactorLoginRequest({ challengeToken, code });
    rememberSignedInUser(data.user);
    return data.user;
  }, [rememberSignedInUser]);

  const signup = useCallback(async (payload) => {
    // Signup returns the user and sets the cookie, so there is no second login
    // round-trip with the password the user just typed.
    const data = await signupRequest(payload);
    rememberSignedInUser(data.user);
    return data.user;
  }, [rememberSignedInUser]);

  const loginWithSupabase = useCallback(async (accessToken) => {
    // The OAuth callback verifies the Supabase token server-side and receives
    // the same httpOnly session cookie as password login.
    const data = await supabaseLoginRequest(accessToken);
    rememberSignedInUser(data.user);
    return data.user;
  }, [rememberSignedInUser]);

  const logout = useCallback(async () => {
    let logoutSucceeded = false;
    try {
      await logoutRequest();
      logoutSucceeded = true;
    } catch {
      // The session may already be gone; local logout still applies.
    }
    sessionEpochRef.current += 1;
    if (logoutSucceeded) clearExplicitLogout();
    else markExplicitLogout();
    setUser(null);
    clearOfflineData();
    resetAppearance();
    try {
      channelRef.current?.postMessage(LOGOUT_MESSAGE);
    } catch {
      // A closed channel must never stop the local logout.
    }
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const updated = await updateMe(payload);
    cacheUser(updated);
    setUser(updated);
    return updated;
  }, []);

  // Kept as an alias: the AI preference is just one field of the same PATCH.
  const updatePreferences = updateProfile;

  const value = useMemo(
    () => ({
      user,
      loading,
      isAuthenticated: Boolean(user),
      login,
      completeTwoFactorLogin,
      signup,
      loginWithSupabase,
      logout,
      updatePreferences,
      updateProfile,
    }),
    [
      user,
      loading,
      login,
      completeTwoFactorLogin,
      signup,
      loginWithSupabase,
      logout,
      updatePreferences,
      updateProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

// Same context, without throwing when a component is rendered in isolation
// (for example chrome overlays in unit tests that do not mount AuthProvider).
export function useOptionalAuth() {
  return useContext(AuthContext);
}

export default AuthContext;
