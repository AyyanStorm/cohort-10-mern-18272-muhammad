import jwt from 'jsonwebtoken';

import env from '../config/env.js';

export const AUTH_COOKIE = 'token';
export const REFRESH_COOKIE = 'refresh_token';
export const AUTH_COOKIE_PATH = '/api';
export const REFRESH_COOKIE_PATH = '/api/auth';

// Path is /api on purpose: the access cookie is only ever needed by the API.
// The refresh cookie is scoped to /api/auth so it is sent to /auth/refresh and
// /auth/logout but not to ordinary data endpoints. The socket.io endpoint is
// mounted under /api/socket.io for the same reason.
function baseOptions(path) {
  return {
    httpOnly: true,
    sameSite: 'strict',
    path,
    // Secure whenever the app runs in production, unless it is explicitly turned
    // off — the demo stack runs NODE_ENV=production behind plain HTTP, where a
    // Secure cookie is silently dropped by the browser.
    secure: env.nodeEnv === 'production' && process.env.COOKIE_SECURE !== 'false',
  };
}

function cookieOptions(token, path) {
  const decoded = jwt.decode(token);
  const options = baseOptions(path);
  if (decoded?.exp) {
    options.maxAge = Math.max(0, decoded.exp * 1000 - Date.now());
  }
  return options;
}

/**
 * Store the access token in the cookie, expiring with the token itself so a
 * lingering cookie can never outlive the JWT it carries.
 */
export function setAuthCookie(res, token) {
  res.cookie(AUTH_COOKIE, token, cookieOptions(token, AUTH_COOKIE_PATH));
}

export function setRefreshCookie(res, token) {
  res.cookie(REFRESH_COOKIE, token, cookieOptions(token, REFRESH_COOKIE_PATH));
}

export function setAuthCookies(res, token, refreshToken) {
  if (token) setAuthCookie(res, token);
  if (refreshToken) setRefreshCookie(res, refreshToken);
}

export function clearAuthCookie(res) {
  res.clearCookie(AUTH_COOKIE, baseOptions(AUTH_COOKIE_PATH));
}

export function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE, baseOptions(REFRESH_COOKIE_PATH));
}

export function clearAuthCookies(res) {
  clearAuthCookie(res);
  clearRefreshCookie(res);
}

export default {
  AUTH_COOKIE,
  REFRESH_COOKIE,
  AUTH_COOKIE_PATH,
  REFRESH_COOKIE_PATH,
  setAuthCookie,
  setRefreshCookie,
  setAuthCookies,
  clearAuthCookie,
  clearRefreshCookie,
  clearAuthCookies,
};
