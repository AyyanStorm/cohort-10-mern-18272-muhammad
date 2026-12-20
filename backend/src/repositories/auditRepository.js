import { db } from '../config/db.js';

const FORBIDDEN_META_KEYS = /^(content|note_content|password|password_hash|token|raw_token|access_token|refresh_token|secret|api_key|provider_api_key|jwt|authorization)$/i;

export function sanitizeAuditMetadata(value, depth = 0) {
  if (value === null || value === undefined) return null;
  if (depth > 4) return '[truncated]';
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => sanitizeAuditMetadata(item, depth + 1));
  if (typeof value === 'object') {
    const output = {};
    for (const [key, item] of Object.entries(value).slice(0, 80)) {
      if (FORBIDDEN_META_KEYS.test(key)) continue;
      output[key] = sanitizeAuditMetadata(item, depth + 1);
    }
    return output;
  }
  if (typeof value === 'string') return value.slice(0, 2000);
  return value;
}

export const auditRepository = {
  async log(entry, trx = null) {
    const database = trx ?? db;
    const [id] = await database('audit_logs').insert({
      actor_id: entry.actorId ?? null,
      actor_role: entry.actorRole ?? null,
      action: entry.action,
      target_type: entry.targetType ?? null,
      target_id: entry.targetId !== undefined && entry.targetId !== null ? String(entry.targetId) : null,
      metadata: entry.metadata ? JSON.stringify(sanitizeAuditMetadata(entry.metadata)) : null,
      ip: entry.ip ?? null,
      user_agent: entry.userAgent ? String(entry.userAgent).slice(0, 500) : null,
    });
    return Number(id);
  },

  async findById(id) {
    return db('audit_logs').where({ id }).first();
  },
};

export default auditRepository;
