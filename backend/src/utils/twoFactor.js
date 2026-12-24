import crypto from 'node:crypto';

import jwt from 'jsonwebtoken';

import env from '../config/env.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BACKUP_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const ISSUER = 'notes-api';
const TOTP_ISSUER = 'MemoSpace';
const TOTP_PERIOD_SECONDS = 30;
const TOTP_DIGITS = 6;
const SECRET_AAD = Buffer.from('memospace-2fa-v1');

// Key material is derived from the server secret; the plaintext TOTP secret is
// never stored in the database or returned by any read endpoint.
function encryptionKey() {
  return crypto.createHash('sha256').update(`${env.jwt.secret}:memospace-2fa`).digest();
}

export function encryptSecret(secret) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  cipher.setAAD(SECRET_AAD);
  const ciphertext = Buffer.concat([cipher.update(String(secret), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

export function decryptSecret(payload) {
  if (!payload || typeof payload !== 'string') return null;
  const [version, ivPart, tagPart, dataPart] = payload.split('.');
  if (version !== 'v1' || !ivPart || !tagPart || !dataPart) return null;
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      encryptionKey(),
      Buffer.from(ivPart, 'base64url'),
    );
    decipher.setAAD(SECRET_AAD);
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(input) {
  const clean = String(input || '').toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) throw new Error('Invalid base32 secret');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateSecret() {
  return base32Encode(crypto.randomBytes(20));
}

export function generateTotp(secret, { time = Date.now(), period = TOTP_PERIOD_SECONDS, digits = TOTP_DIGITS } = {}) {
  const counter = Math.floor(time / 1000 / period);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const digest = crypto.createHmac('sha1', base32Decode(secret)).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  const code = binary % 10 ** digits;
  return String(code).padStart(digits, '0');
}

/**
 * Returns the matching time-step counter (so callers can reject replays) or
 * null when the code is not valid inside the allowed window.
 */
export function verifyTotp(secret, token, { time = Date.now(), window = 1, period = TOTP_PERIOD_SECONDS } = {}) {
  const code = String(token || '').trim();
  if (!/^\d{6}$/.test(code)) return null;
  let decodedSecret;
  try {
    decodedSecret = base32Decode(secret);
  } catch {
    return null;
  }
  if (decodedSecret.length < 10) return null;
  const currentStep = Math.floor(time / 1000 / period);
  for (let offset = -window; offset <= window; offset += 1) {
    const step = currentStep + offset;
    if (step < 0) continue;
    const candidate = generateTotp(secret, { time: step * period * 1000, period });
    const a = Buffer.from(code);
    const b = Buffer.from(candidate);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return step;
  }
  return null;
}

export function buildOtpAuthUri({ secret, email }) {
  const label = encodeURIComponent(`${TOTP_ISSUER}:${email || 'account'}`);
  const params = new URLSearchParams({
    secret,
    issuer: TOTP_ISSUER,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

export function normalizeBackupCode(input) {
  return String(input || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function hashBackupCode(code) {
  return crypto
    .createHmac('sha256', env.jwt.secret)
    .update(`memospace-backup:${normalizeBackupCode(code)}`)
    .digest('hex');
}

export function generateBackupCodes(count = 8) {
  const codes = [];
  while (codes.length < count) {
    let raw = '';
    for (let i = 0; i < 8; i += 1) {
      raw += BACKUP_ALPHABET[crypto.randomInt(BACKUP_ALPHABET.length)];
    }
    const code = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}

export function signTwoFactorChallenge(user) {
  const jti = crypto.randomUUID();
  const token = jwt.sign(
    {
      sub: String(user.id),
      purpose: 'two_factor',
      jti,
      ver: user.token_version ?? 0,
    },
    env.jwt.secret,
    { expiresIn: '5m', issuer: ISSUER },
  );
  const decoded = jwt.decode(token);
  return {
    token,
    jti,
    expiresAt: decoded?.exp ? new Date(decoded.exp * 1000) : new Date(Date.now() + 5 * 60 * 1000),
  };
}

export function verifyTwoFactorChallenge(token) {
  const payload = jwt.verify(token, env.jwt.secret, { issuer: ISSUER });
  if (payload?.purpose !== 'two_factor' || !payload.jti || !payload.sub) {
    throw new Error('Invalid two-factor challenge');
  }
  return payload;
}

export default {
  encryptSecret,
  decryptSecret,
  generateSecret,
  generateTotp,
  verifyTotp,
  buildOtpAuthUri,
  generateBackupCodes,
  normalizeBackupCode,
  hashBackupCode,
  signTwoFactorChallenge,
  verifyTwoFactorChallenge,
};
