import bcrypt from 'bcrypt';

import env from '../config/env.js';

export function hashPassword(plain) {
  return bcrypt.hash(plain, env.bcryptRounds);
}

export function verifyPassword(plain, hash) {
  // Social-only accounts have no password hash; never let bcrypt throw on null.
  if (typeof hash !== 'string' || hash.length === 0) return Promise.resolve(false);
  return bcrypt.compare(plain, hash);
}

export default { hashPassword, verifyPassword };
