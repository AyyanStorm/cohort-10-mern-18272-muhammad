import crypto from 'node:crypto';

// The raw token only ever exists in the email link; the database stores its hash
// so a leaked table cannot be used to reset accounts.
export function createResetToken() {
  const token = crypto.randomBytes(32).toString('hex');
  return { token, hash: hashResetToken(token) };
}

export function hashResetToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export default { createResetToken, hashResetToken };
