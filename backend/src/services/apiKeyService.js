import crypto from 'node:crypto';

import { db } from '../config/db.js';
import { AppError } from '../utils/AppError.js';

export const API_KEY_SCOPES = ['profile:read', 'notes:read', 'notes:write', 'tasks:read', 'tasks:write'];

function hashKey(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function parseScopes(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

function dto(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    prefix: row.key_prefix,
    scopes: parseScopes(row.scopes),
    lastUsedAt: row.last_used_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

function validateScopes(scopes) {
  const list = [...new Set(Array.isArray(scopes) ? scopes : [])];
  if (list.length === 0) throw new AppError('Choose at least one API scope', 400, 'API_KEY_SCOPES_REQUIRED');
  const invalid = list.filter((scope) => !API_KEY_SCOPES.includes(scope));
  if (invalid.length > 0) throw new AppError('Invalid API scope', 400, 'API_KEY_SCOPE_INVALID');
  return list;
}

async function issueKey(userId, { name, scopes, expiresAt = null }) {
  const cleanName = String(name || '').trim().slice(0, 100);
  if (!cleanName) throw new AppError('API key name is required', 400, 'API_KEY_NAME_REQUIRED');
  const cleanScopes = validateScopes(scopes);
  let expiry = null;
  if (expiresAt) {
    const parsed = new Date(expiresAt);
    if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
      throw new AppError('Expiry must be a future date', 400, 'API_KEY_EXPIRY_INVALID');
    }
    expiry = parsed;
  }
  const raw = `msk_${crypto.randomBytes(24).toString('hex')}`;
  const [id] = await db('api_keys').insert({
    user_id: userId,
    name: cleanName,
    key_prefix: raw.slice(0, 12),
    key_hash: hashKey(raw),
    scopes: JSON.stringify(cleanScopes),
    expires_at: expiry,
  });
  const row = await db('api_keys').where({ id }).first();
  return { key: raw, apiKey: dto(row) };
}

export const apiKeyService = {
  API_KEY_SCOPES,

  async list(userId) {
    const rows = await db('api_keys').where({ user_id: userId }).orderBy('created_at', 'desc');
    return { apiKeys: rows.map(dto), scopes: API_KEY_SCOPES };
  },

  async create(userId, payload) {
    return issueKey(userId, payload);
  },

  async revoke(userId, rawId) {
    const id = Number(rawId);
    const row = await db('api_keys').where({ id, user_id: userId }).first();
    if (!row) throw new AppError('API key not found', 404, 'API_KEY_NOT_FOUND');
    if (!row.revoked_at) await db('api_keys').where({ id }).update({ revoked_at: new Date() });
    return { id, revoked: true };
  },

  async rotate(userId, rawId) {
    const id = Number(rawId);
    const row = await db('api_keys').where({ id, user_id: userId }).first();
    if (!row) throw new AppError('API key not found', 404, 'API_KEY_NOT_FOUND');
    if (row.revoked_at) throw new AppError('Revoked API keys cannot be rotated', 400, 'API_KEY_REVOKED');
    const scopes = parseScopes(row.scopes);
    await db('api_keys').where({ id }).update({ revoked_at: new Date() });
    return issueKey(userId, { name: row.name, scopes, expiresAt: row.expires_at });
  },

  async authenticate(rawKey) {
    const raw = String(rawKey || '').trim();
    if (!raw) throw new AppError('API key is required', 401, 'API_KEY_REQUIRED');
    const row = await db('api_keys').where({ key_hash: hashKey(raw) }).first();
    if (!row || row.revoked_at) throw new AppError('Invalid API key', 401, 'API_KEY_INVALID');
    if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) {
      throw new AppError('API key has expired', 401, 'API_KEY_EXPIRED');
    }
    const user = await db('users').where({ id: row.user_id }).select('id', 'name', 'email', 'role', 'status').first();
    if (!user || (user.status && user.status !== 'active')) {
      throw new AppError('API key owner is not active', 401, 'API_KEY_INVALID');
    }
    await db('api_keys').where({ id: row.id }).update({ last_used_at: new Date() });
    return {
      user,
      scopes: parseScopes(row.scopes),
      keyId: row.id,
      keyPrefix: row.key_prefix,
    };
  },
};

export default apiKeyService;
