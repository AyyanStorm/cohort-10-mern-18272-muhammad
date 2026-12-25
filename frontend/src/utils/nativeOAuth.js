export const NATIVE_OAUTH_REDIRECT = 'memospace://auth/callback';

/**
 * Native sign-in returns through the already-allowlisted web callback first
 * (`/auth/callback?native=1`), then the web callback relays the result to the
 * app via the custom scheme. This avoids requiring a separate custom-scheme
 * entry in the Supabase redirect allowlist.
 */
export function oauthRedirectTo({ isNative = false, origin = '' } = {}) {
  const callback = `${String(origin).replace(/\/$/, '')}/auth/callback`;
  return isNative ? `${callback}?native=1` : callback;
}

/**
 * Converts the browser relay callback back to the custom-scheme deep link
 * handled by the Android app, dropping the internal `native` marker.
 */
export function buildNativeRelayUrl(search) {
  const params = new URLSearchParams(String(search || '').replace(/^\?/, ''));
  params.delete('native');
  const query = params.toString();
  return `${NATIVE_OAUTH_REDIRECT}${query ? `?${query}` : ''}`;
}

/**
 * Converts a native custom-scheme callback into an in-app route. Returns null
 * for anything that is not exactly memospace://auth/callback...
 */
export function buildInAppCallbackPath(callbackUrl) {
  if (typeof callbackUrl !== 'string' || !callbackUrl.trim()) return null;
  let parsed;
  try {
    parsed = new URL(callbackUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'memospace:' || parsed.hostname !== 'auth' || parsed.pathname !== '/callback') {
    return null;
  }
  return `/auth/callback${parsed.search}`;
}

export default {
  NATIVE_OAUTH_REDIRECT,
  oauthRedirectTo,
  buildNativeRelayUrl,
  buildInAppCallbackPath,
};
