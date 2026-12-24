import crypto from 'node:crypto';

import jwt from 'jsonwebtoken';

import env from '../config/env.js';

const ISSUER = 'notes-api';

export function signAccessToken(user) {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    { sub: String(user.id), email: user.email, jti, ver: user.token_version ?? 0 },
    env.jwt.secret,
    {
      expiresIn: env.jwt.expiresIn,
      issuer: ISSUER,
    },
  );
  const decoded = jwt.decode(token);
  const expiresAt = decoded?.exp ? new Date(decoded.exp * 1000) : new Date(Date.now() + 60 * 60 * 1000);
  return { token, jti, expiresAt };
}

export function verifyAccessToken(token) {
  const payload = jwt.verify(token, env.jwt.secret, { issuer: ISSUER });
  // Password-login challenges are signed with the same key but are only valid
  // at the 2FA verification endpoint, never as a session credential.
  if (payload?.purpose) {
    throw new Error('Invalid token type');
  }
  return payload;
}

export default { signAccessToken, verifyAccessToken };
