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
import { cacheUser, clearOfflineData, getCachedUser } from '../utils/offlineStore.js';

const AuthContext = createContext(null);

// Tabs of this app share one session cookie, so when one tab logs out the others
// must drop their in-memory user too (protected routes then redirect to /login).
export const AUTH_CHANNEL_NAME = 'notes-auth';
export const LOGOUT_MESSAGE = { type: 'logout' };

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // Always ask the API who we are on boot: the session cookie is httpOnly, so
  // the browser is the only source of truth and JS cannot look for a token.
  const [loading, setLoading] = useState(true);
  const channelRef = useRef(null);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;

    const channel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    channelRef.current = channel;
    channel.onmessage = (event) => {
      if (event?.data?.type === 'logout') {
        // Another tab logged out: forget the user here so protected screens
        // redirect to /login instead of showing a dead session.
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
        const cached = getCachedUser();
        if (active && isNetworkError(err) && cached) {
          applyAppearanceForUser(cached.id);
          setUser(cached);
        } else {
          clearOfflineData();
          resetAppearance();
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const rememberSignedInUser = useCallback((nextUser) => {
    const previous = getCachedUser();
    if (previous && nextUser && String(previous.id) !== String(nextUser.id)) {
      clearOfflineData();
    }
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
    try {
      await logoutRequest();
    } catch {
      // The session may already be gone; local logout still applies.
    }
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
