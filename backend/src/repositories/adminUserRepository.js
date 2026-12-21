import { db } from '../config/db.js';

const BASIC_COLUMNS = ['id', 'name', 'email', 'role', 'status', 'created_at'];
const SAFE_COLUMNS = ['id', 'name', 'email', 'role', 'status', 'suspended_until', 'suspended_reason', 'last_login_at', 'deleted_at', 'ai_daily_limit', 'storage_limit_mb', 'feature_flags', 'created_at', 'updated_at'];

function parseFlags(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  try { return JSON.parse(value); } catch { return null; }
}

export function toAdminUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    status: row.status,
    suspendedUntil: row.suspended_until ?? null,
    suspendedReason: row.suspended_reason ?? null,
    lastLoginAt: row.last_login_at ?? null,
    deletedAt: row.deleted_at ?? null,
    aiDailyLimit: row.ai_daily_limit ?? null,
    storageLimitMb: row.storage_limit_mb ?? null,
    featureFlags: parseFlags(row.feature_flags),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function toBasicUser(row) {
  if (!row) return null;
  return { id: row.id, name: row.name, email: row.email, role: row.role, status: row.status, createdAt: row.created_at };
}

export const adminUserRepository = {
  async list({ search, role, status, sort = 'created_at', order = 'desc', page = 1, limit = 25, includeDeleted = true } = {}) {
    const base = db('users');
    const term = search ? `%${String(search).trim().replace(/[%_]/g, '\\$&')}%` : null;
    if (term) base.where((b) => b.where('name', 'like', term).orWhere('email', 'like', term));
    if (role) base.andWhere('role', role);
    if (status) base.andWhere('status', status);
    else if (!includeDeleted) base.andWhereNot('status', 'deleted');
    const [{ total }] = await base.clone().count({ total: '*' });
    const allowedSort = { created_at: 'created_at', name: 'name', email: 'email', role: 'role', status: 'status', last_login_at: 'last_login_at' };
    const sortCol = allowedSort[sort] || 'created_at';
    const direction = String(order).toLowerCase() === 'asc' ? 'asc' : 'desc';
    const rows = await base.clone().select(BASIC_COLUMNS).orderBy(sortCol, direction).orderBy('id', 'desc').limit(limit).offset((page - 1) * limit);
    const totalNum = Number(total);
    return { users: rows.map(toBasicUser), pagination: { page, limit, total: totalNum, hasMore: page * limit < totalNum, totalPages: Math.max(1, Math.ceil(totalNum / limit)) } };
  },

  async findById(id) {
    const row = await db('users').select(SAFE_COLUMNS).where({ id }).first();
    return toAdminUser(row);
  },

  async findRawById(id, trx = null) {
    const database = trx ?? db;
    return database('users').select(SAFE_COLUMNS).where({ id }).first();
  },

  async update(id, patch, trx = null) {
    const database = trx ?? db;
    const values = { ...patch };
    if (values.feature_flags !== undefined) values.feature_flags = values.feature_flags === null ? null : JSON.stringify(values.feature_flags);
    await database('users').where({ id }).update(values);
    return toAdminUser(await database('users').select(SAFE_COLUMNS).where({ id }).first());
  },

  async metadata(id) {
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const [[noteCount], [tagCount], [folderCount], [attachmentStorage], [versionStorage], [aiDay], [aiMonth], [aiFailures], [shareCount], [sessionCount], historyRows] = await Promise.all([
      db('notes').where({ user_id: id }).whereNull('deleted_at').count({ total: '*' }),
      db('tags').where({ user_id: id }).count({ total: '*' }),
      db('folders').where({ user_id: id }).count({ total: '*' }),
      db('note_attachments').where({ user_id: id }).sum({ total: 'size_bytes' }),
      db('file_versions').where({ user_id: id }).sum({ total: 'size_bytes' }),
      db('jobs').where({ user_id: id }).where('type', 'like', 'ai.%').andWhere('created_at', '>=', dayStart).count({ total: 'id' }),
      db('jobs').where({ user_id: id }).where('type', 'like', 'ai.%').andWhere('created_at', '>=', monthStart).count({ total: 'id' }),
      db('jobs').where({ user_id: id }).where('type', 'like', 'ai.%').andWhere('status', 'failed').andWhere('created_at', '>=', monthStart).count({ total: 'id' }),
      db('note_shares').where({ user_id: id, active: true }).whereNull('revoked_at').count({ total: '*' }),
      db('user_sessions').where({ user_id: id }).whereNull('revoked_at').andWhere('expires_at', '>', now).count({ total: '*' }),
      db('audit_logs').where({ target_type: 'user', target_id: String(id) }).orderBy('created_at', 'desc').orderBy('id', 'desc').limit(50),
    ]);
    const statusHistory = historyRows.map((row) => {
      let metadata = null;
      try { metadata = row.metadata ? (typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata) : null; } catch { metadata = null; }
      return { id: row.id, action: row.action, actorId: row.actor_id ?? null, actorRole: row.actor_role ?? null, metadata, createdAt: row.created_at };
    });
    return {
      counts: { notes: Number(noteCount?.total ?? 0), tags: Number(tagCount?.total ?? 0), folders: Number(folderCount?.total ?? 0) },
      storageUsedBytes: Number(attachmentStorage?.total ?? 0) + Number(versionStorage?.total ?? 0),
      aiUsage: { callsToday: Number(aiDay?.total ?? 0), callsThisMonth: Number(aiMonth?.total ?? 0), failuresThisMonth: Number(aiFailures?.total ?? 0) },
      shareLinksCount: Number(shareCount?.total ?? 0),
      activeSessions: Number(sessionCount?.total ?? 0),
      statusHistory,
    };
  },
};

export default adminUserRepository;
