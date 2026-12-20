import { logger } from '../config/logger.js';
import auditRepository from '../repositories/auditRepository.js';

function requestMeta(req) {
  if (!req) return {};
  return {
    ip: req.ip || null,
    userAgent: req.headers?.['user-agent'] || null,
  };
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
};

export default auditService;
