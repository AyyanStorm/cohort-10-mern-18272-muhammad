import { db } from '../config/db.js';

const FORBIDDEN_META_KEYS = /^(content|note_content|password|password_hash|token|raw_token|access_token|refresh_token|secret|api_key|provider_api_key|jwt|authorization)$/i;
const COLUMNS = ['id', 'actor_id', 'actor_role', 'action', 'target_type', 'target_id', 'metadata', 'ip', 'user_agent', 'created_at'];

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

function parseMetadata(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return null; }
}

export function auditDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    actorId: row.actor_id ?? null,
    actorRole: row.actor_role || null,
    action: row.action,
    targetType: row.target_type || null,
    targetId: row.target_id ?? null,
    metadata: parseMetadata(row.metadata),
    ip: row.ip || null,
    userAgent: row.user_agent || null,
    createdAt: row.created_at,
  };
}

function buildQuery(filters = {}) {
  const query = db('audit_logs');
  if (filters.actorId) query.andWhere('actor_id', filters.actorId);
  else if (filters.actor && !['user', 'moderator', 'admin', 'super_admin'].includes(filters.actor) && /^\d+$/.test(String(filters.actor))) query.andWhere('actor_id', Number(filters.actor));
  else if (filters.actor) query.andWhere('actor_role', filters.actor);
  if (filters.action) query.andWhere('action', 'like', `%${String(filters.action).replace(/[%_]/g, '\\$&')}%`);
  if (filters.targetType) query.andWhere('target_type', filters.targetType);
  if (filters.targetId) query.andWhere('target_id', String(filters.targetId));
  if (filters.target && !filters.targetId) {
    const term = `%${String(filters.target).replace(/[%_]/g, '\\$&')}%`;
    query.andWhere((b) => b.where('target_id', 'like', term).orWhere('target_type', 'like', term));
  }
  if (filters.from) query.andWhere('created_at', '>=', `${filters.from} 00:00:00`);
  if (filters.to) query.andWhere('created_at', '<=', `${filters.to} 23:59:59`);
  return query;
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
    const row = await db('audit_logs').select(COLUMNS).where({ id }).first();
    return auditDto(row);
  },

  async list(filters = {}) {
    const page = Math.max(1, Number(filters.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(filters.limit) || 25));
    const [{ total }] = await buildQuery(filters).count({ total: '*' });
    const rows = await buildQuery(filters)
      .select(COLUMNS)
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc')
      .limit(limit)
      .offset((page - 1) * limit);
    const totalNum = Number(total);
    return {
      logs: rows.map(auditDto),
      pagination: { page, limit, total: totalNum, hasMore: page * limit < totalNum, totalPages: Math.max(1, Math.ceil(totalNum / limit)) },
    };
  },

  async *iterate(filters = {}) {
    const batchSize = 500;
    let lastId = null;
    for (;;) {
      const query = buildQuery(filters).select(COLUMNS);
      if (lastId) query.andWhere('id', '<', lastId);
      const rows = await query.orderBy('id', 'desc').limit(batchSize);
      if (!rows.length) break;
      for (const row of rows) yield row;
      lastId = rows[rows.length - 1].id;
      if (rows.length < batchSize) break;
    }
  },
};

export default auditRepository;
