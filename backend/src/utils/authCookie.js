import jwt from 'jsonwebtoken';

import env from '../config/env.js';

export const AUTH_COOKIE = 'token';

// Path is /api on purpose: the cookie is only ever needed by the API. The
// socket.io endpoint is mounted under /api/socket.io for the same reason.
function baseOptions() {
  return {
    httpOnly: true,
    sameSite: 'strict',
    path: '/api',
    // Secure whenever the app runs in production, unless it is explicitly turned
    // off — the demo stack runs NODE_ENV=production behind plain HTTP, where a
    // Secure cookie is silently dropped by the browser.
    secure: env.nodeEnv === 'production' && process.env.COOKIE_SECURE !== 'false',
  };
}

/**
 * Store the access token in the cookie, expiring with the token itself so a
 * lingering cookie can never outlive the JWT it carries.
 */
export function setAuthCookie(res, token) {
  const decoded = jwt.decode(token);
  const options = baseOptions();
  if (decoded?.exp) {
    options.maxAge = Math.max(0, decoded.exp * 1000 - Date.now());
  }
  res.cookie(AUTH_COOKIE, token, options);
}

export function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE, baseOptions());
}

export default { AUTH_COOKIE, setAuthCookie, clearAuthCookie };
