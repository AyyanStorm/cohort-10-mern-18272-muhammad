import crypto from 'node:crypto';

import jwt from 'jsonwebtoken';

import env from '../config/env.js';

const ISSUER = 'notes-api';
const ACCESS_TOKEN_TYPE = 'access';
const REFRESH_TOKEN_TYPE = 'refresh';
const FALLBACK_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function expiresAtFromToken(token, fallbackMs = FALLBACK_TTL_MS) {
  const decoded = jwt.decode(token);
  return decoded?.exp ? new Date(decoded.exp * 1000) : new Date(Date.now() + fallbackMs);
}

export function signAccessToken(user, { sid = null } = {}) {
  const jti = crypto.randomUUID();
  const payload = {
    sub: String(user.id),
    email: user.email,
    jti,
    ver: user.token_version ?? 0,
    typ: ACCESS_TOKEN_TYPE,
  };
  if (sid) payload.sid = String(sid);

  const token = jwt.sign(payload, env.jwt.secret, {
    expiresIn: env.jwt.expiresIn,
    issuer: ISSUER,
  });

  return { token, jti, expiresAt: expiresAtFromToken(token) };
}

export function signRefreshToken(user) {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    { sub: String(user.id), jti, ver: user.token_version ?? 0, typ: REFRESH_TOKEN_TYPE },
    env.jwt.secret,
    { expiresIn: env.jwt.refreshExpiresIn, issuer: ISSUER },
  );
  return { token, jti, expiresAt: expiresAtFromToken(token) };
}

export function verifyAccessToken(token) {
  const payload = jwt.verify(token, env.jwt.secret, { issuer: ISSUER });
  // Password-login challenges are signed with the same key but are only valid
  // at the 2FA verification endpoint, never as a session credential.
  if (payload?.purpose || payload?.typ === REFRESH_TOKEN_TYPE) {
    throw new Error('Invalid token type');
  }
  return payload;
}

export function verifyRefreshToken(token) {
  const payload = jwt.verify(token, env.jwt.secret, { issuer: ISSUER });
  if (payload?.typ !== REFRESH_TOKEN_TYPE) {
    throw new Error('Invalid token type');
  }
  return payload;
}

export default { signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken };
