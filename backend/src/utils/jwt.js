import crypto from 'node:crypto';

import jwt from 'jsonwebtoken';

import env from '../config/env.js';

const ISSUER = 'notes-api';

export function signAccessToken(user) {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ sub: String(user.id), email: user.email, jti }, env.jwt.secret, {
    expiresIn: env.jwt.expiresIn,
    issuer: ISSUER,
  });
  return { token, jti };
}

export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwt.secret, { issuer: ISSUER });
}

export default { signAccessToken, verifyAccessToken };
