import { db } from '../config/db.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import auditService from './auditService.js';

function parseDetails(row) {
  return {
    id: row.id,
    noteShareId: row.note_share_id,
    reason: row.reason,
    details: row.details ?? '',
    status: row.status,
    resolvedBy: row.resolved_by ?? null,
    resolvedAt: row.resolved_at ?? null,
    createdAt: row.created_at,
  };
}

export const moderationService = {
  async listReports(query = {}) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const base = db('note_reports as r');
    if (query.status) base.where('r.status', query.status);
    if (query.reason) base.where('r.reason', query.reason);
    const [{ total }] = await base.clone().count({ total: '*' });
    const rows = await base.clone()
      .leftJoin('note_shares as s', 's.id', 'r.note_share_id')
      .leftJoin('notes as n', 'n.id', 's.note_id')
      .leftJoin('users as u', 'u.id', 's.user_id')
      .select('r.*', 's.active as share_active', 's.token as share_token', 's.views', 's.note_id', 's.created_at as share_created_at', 'n.title as note_title', 'n.content as note_content', 'u.id as owner_id', 'u.name as owner_name', 'u.email as owner_email', 'u.status as owner_status')
      .orderBy('r.created_at', 'desc').orderBy('r.id', 'desc')
      .limit(limit).offset((page - 1) * limit);
    const totalNum = Number(total);
    return {
      reports: rows.map((row) => ({
        ...parseDetails(row),
        share: row.note_share_id ? {
          id: row.note_share_id,
          active: Boolean(row.share_active),
          token: row.share_token,
          views: row.views ?? 0,
          noteId: row.note_id,
          createdAt: row.share_created_at,
        } : null,
        owner: row.owner_id ? { id: row.owner_id, name: row.owner_name, email: row.owner_email, status: row.owner_status } : null,
        notePreview: row.note_id ? { id: row.note_id, title: row.note_title, content: (row.note_content || '').slice(0, 5000) } : null,
      })),
      pagination: { page, limit, total: totalNum, hasMore: page * limit < totalNum, totalPages: Math.max(1, Math.ceil(totalNum / limit)) },
    };
  },

  async resolveReport(actor, id, { status }, req = null) {
    const existing = await db('note_reports').where({ id }).first();
    if (!existing) throw new AppError('Report not found', 404, 'REPORT_NOT_FOUND');
    if (!['dismissed', 'actioned'].includes(status)) throw new AppError('status must be dismissed or actioned', 400, 'INVALID_REPORT_STATUS');
    if (existing.status !== 'open') throw new AppError('Report has already been resolved', 409, 'REPORT_ALREADY_RESOLVED');
    const row = await db.transaction(async (trx) => {
      await trx('note_reports').where({ id }).update({ status, resolved_by: actor.id, resolved_at: new Date() });
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'report.resolved',
        targetType: 'report',
        targetId: id,
        metadata: { status, shareId: existing.note_share_id },
      }, { trx, req });
      return trx('note_reports').where({ id }).first();
    });
    logger.info({ event: 'report.resolved', actorId: actor.id, reportId: id, status }, 'report resolved');
    return { report: parseDetails(row) };
  },
};

export default moderationService;
