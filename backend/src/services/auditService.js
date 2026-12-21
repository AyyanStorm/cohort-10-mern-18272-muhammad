import { logger } from '../config/logger.js';
import { hasPermission } from '../config/permissions.js';
import auditRepository from '../repositories/auditRepository.js';

function requestMeta(req) {
  if (!req) return {};
  return {
    ip: req.ip || null,
    userAgent: req.headers?.['user-agent'] || null,
  };
}

function csvCell(value) {
  const text = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const auditService = {
  async log(entry, { trx = null, req = null } = {}) {
    const meta = requestMeta(req);
    const record = {
      actorId: entry.actorId ?? req?.user?.id ?? null,
      actorRole: entry.actorRole ?? req?.user?.role ?? null,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      metadata: entry.metadata ?? null,
      ip: entry.ip ?? meta.ip,
      userAgent: entry.userAgent ?? meta.userAgent,
    };
    try {
      return await auditRepository.log(record, trx);
    } catch (error) {
      logger.error({ event: 'audit.write_failed', action: entry.action, err: error }, 'audit log write failed');
      if (trx) throw error;
      return null;
    }
  },

  async list(actor, filters = {}) {
    const scoped = { ...filters };
    if (!hasPermission(actor.role, 'auditlog:read_all')) {
      scoped.actorId = actor.id;
      delete scoped.actor;
      delete scoped.target;
      delete scoped.targetType;
      delete scoped.targetId;
    }
    return auditRepository.list(scoped);
  },

  async exportRows(actor, filters = {}) {
    if (!hasPermission(actor.role, 'auditlog:export')) {
      const error = new Error('Only a super admin can export audit logs');
      error.statusCode = 403;
      error.code = 'FORBIDDEN';
      throw error;
    }
    return auditRepository.iterate(filters);
  },

  async findById(id) {
    return auditRepository.findById(id);
  },

  formatCsv(logs) {
    const header = 'id,created_at,actor_id,actor_role,action,target_type,target_id,ip,user_agent,metadata\n';
    let body = '';
    for (const log of logs) {
      const row = [log.id, log.created_at ? new Date(log.created_at).toISOString() : '', log.actor_id ?? '', log.actor_role ?? '', log.action, log.target_type ?? '', log.target_id ?? '', log.ip ?? '', log.user_agent ?? '', log.metadata || ''];
      body += `${row.map(csvCell).join(',')}\n`;
    }
    return header + body;
  },
};

export default auditService;
