import { db } from '../config/db.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import auditService from './auditService.js';
import settingsService from './settingsService.js';

function dto(row) {
  if (!row) return null;
  return {
    id: row.id,
    message: row.message,
    type: row.type,
    startsAt: row.starts_at ?? null,
    endsAt: row.ends_at ?? null,
    createdBy: row.created_by ?? null,
    active: Boolean(row.active),
    createdAt: row.created_at,
  };
}

function cleanWindow(payload, existing = {}) {
  const startsAt = payload.startsAt !== undefined ? payload.startsAt : existing.starts_at;
  const endsAt = payload.endsAt !== undefined ? payload.endsAt : existing.ends_at;
  if (startsAt && endsAt && new Date(startsAt) > new Date(endsAt)) throw new AppError('endsAt must be after startsAt', 400, 'INVALID_ANNOUNCEMENT_WINDOW');
  return { startsAt: startsAt ? new Date(startsAt) : null, endsAt: endsAt ? new Date(endsAt) : null };
}

export const announcementService = {
  async listAdmin(query = {}) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const [{ total }] = await db('announcements').count({ total: '*' });
    const rows = await db('announcements').orderBy('created_at', 'desc').orderBy('id', 'desc').limit(limit).offset((page - 1) * limit);
    const totalNum = Number(total);
    return { announcements: rows.map(dto), pagination: { page, limit, total: totalNum, hasMore: page * limit < totalNum, totalPages: Math.max(1, Math.ceil(totalNum / limit)) } };
  },

  async active() {
    const now = new Date();
    const rows = await db('announcements')
      .where({ active: true })
      .andWhere((b) => b.whereNull('starts_at').orWhere('starts_at', '<=', now))
      .andWhere((b) => b.whereNull('ends_at').orWhere('ends_at', '>=', now))
      .orderBy('created_at', 'desc');
    const list = rows.map(dto);
    if (await settingsService.isMaintenanceMode()) {
      list.unshift({ id: 'maintenance-mode', message: 'MemoSpace is under maintenance. Some actions are temporarily unavailable.', type: 'maintenance', startsAt: null, endsAt: null, createdBy: null, active: true, createdAt: null });
    }
    return list;
  },

  async create(actor, payload, req = null) {
    const { startsAt, endsAt } = cleanWindow(payload);
    const row = await db.transaction(async (trx) => {
      const [id] = await trx('announcements').insert({
        message: payload.message.trim(),
        type: payload.type || 'info',
        starts_at: startsAt,
        ends_at: endsAt,
        created_by: actor.id,
        active: payload.active !== undefined ? Boolean(payload.active) : true,
      });
      await auditService.log({ actorId: actor.id, actorRole: actor.role, action: 'announcement.created', targetType: 'announcement', targetId: id, metadata: { type: payload.type || 'info' } }, { trx, req });
      return trx('announcements').where({ id }).first();
    });
    logger.info({ event: 'announcement.created', actorId: actor.id, announcementId: row.id }, 'announcement created');
    return { announcement: dto(row) };
  },

  async update(actor, id, payload, req = null) {
    const existing = await db('announcements').where({ id }).first();
    if (!existing) throw new AppError('Announcement not found', 404, 'ANNOUNCEMENT_NOT_FOUND');
    const { startsAt, endsAt } = cleanWindow(payload, existing);
    const patch = {};
    if (payload.message !== undefined) patch.message = payload.message.trim();
    if (payload.type !== undefined) patch.type = payload.type;
    if (payload.active !== undefined) patch.active = Boolean(payload.active);
    if (payload.startsAt !== undefined) patch.starts_at = startsAt;
    if (payload.endsAt !== undefined) patch.ends_at = endsAt;
    if (Object.keys(patch).length === 0) throw new AppError('No fields to update', 400, 'NO_FIELDS');
    const row = await db.transaction(async (trx) => {
      await trx('announcements').where({ id }).update(patch);
      await auditService.log({ actorId: actor.id, actorRole: actor.role, action: 'announcement.updated', targetType: 'announcement', targetId: id, metadata: { keys: Object.keys(patch) } }, { trx, req });
      return trx('announcements').where({ id }).first();
    });
    return { announcement: dto(row) };
  },

  async remove(actor, id, req = null) {
    const existing = await db('announcements').where({ id }).first();
    if (!existing) throw new AppError('Announcement not found', 404, 'ANNOUNCEMENT_NOT_FOUND');
    await db.transaction(async (trx) => {
      await trx('announcements').where({ id }).del();
      await auditService.log({ actorId: actor.id, actorRole: actor.role, action: 'announcement.deleted', targetType: 'announcement', targetId: id, metadata: {} }, { trx, req });
    });
    return { id };
  },
};

export default announcementService;
