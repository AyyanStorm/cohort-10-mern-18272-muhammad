import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import { loginRequest, logoutRequest, signupRequest, supabaseLoginRequest } from '../api/auth.js';
import { fetchMe, updateMe } from '../api/users.js';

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
        if (active) setUser(me);
      } catch {
        // No valid session: stay logged out.
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const data = await loginRequest(credentials);
    setUser(data.user);
    return data.user;
  }, []);

  const signup = useCallback(async (payload) => {
    // Signup returns the user and sets the cookie, so there is no second login
    // round-trip with the password the user just typed.
    const data = await signupRequest(payload);
    setUser(data.user);
    return data.user;
  }, []);

  const loginWithSupabase = useCallback(async (accessToken) => {
    // The OAuth callback verifies the Supabase token server-side and receives
    // the same httpOnly session cookie as password login.
    const data = await supabaseLoginRequest(accessToken);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } catch {
      // The session may already be gone; local logout still applies.
    }
    setUser(null);
    try {
      channelRef.current?.postMessage(LOGOUT_MESSAGE);
    } catch {
      // A closed channel must never stop the local logout.
    }
  }, []);

  const updateProfile = useCallback(async (payload) => {
    const updated = await updateMe(payload);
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

export default AuthContext;
