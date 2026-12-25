export const NATIVE_OAUTH_REDIRECT = 'memospace://auth/callback';

export function oauthRedirectTo({ isNative = false, origin = '' } = {}) {
  if (isNative) return NATIVE_OAUTH_REDIRECT;
  return `${String(origin).replace(/\/$/, '')}/auth/callback`;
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

export default { NATIVE_OAUTH_REDIRECT, oauthRedirectTo, buildInAppCallbackPath };
