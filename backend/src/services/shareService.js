import crypto from 'node:crypto';

import { db } from '../config/db.js';
import env from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import auditService from './auditService.js';

function shareDto(row) {
  return {
    id: row.id,
    noteId: row.note_id,
    userId: row.user_id,
    token: row.token,
    active: Boolean(row.active),
    views: row.views ?? 0,
    createdAt: row.created_at,
    revokedAt: row.revoked_at ?? null,
  };
}

function publicShareDto(row) {
  return {
    share: { token: row.token, createdAt: row.created_at, views: row.views ?? 0 },
    note: {
      id: row.note_id,
      title: row.title,
      content: row.content,
      updatedAt: row.updated_at,
      author: { name: row.author_name },
    },
  };
}

async function findOwnedNote(userId, noteId) {
  const note = await db('notes').where({ id: noteId, user_id: userId }).whereNull('deleted_at').first();
  if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  return note;
}

function hashIp(ip) {
  return crypto.createHmac('sha256', env.jwt.secret).update(String(ip || 'unknown')).digest('hex');
}

export const shareService = {
  async createShare(userId, noteId) {
    await findOwnedNote(userId, noteId);
    const token = crypto.randomBytes(24).toString('hex');
    const [id] = await db('note_shares').insert({ note_id: noteId, user_id: userId, token, active: true });
    const row = await db('note_shares').where({ id }).first();
    logger.info({ event: 'share.created', userId, noteId, shareId: id }, 'note share link created');
    return { share: { ...shareDto(row), url: `${env.clientUrl}/s/${token}` } };
  },

  async listOwnShares(userId, noteId) {
    await findOwnedNote(userId, noteId);
    const rows = await db('note_shares').where({ note_id: noteId, user_id: userId }).orderBy('created_at', 'desc');
    return { shares: rows.map(shareDto) };
  },

  async revokeOwnShare(userId, noteId, shareId) {
    const share = await db('note_shares').where({ id: shareId, note_id: noteId, user_id: userId }).first();
    if (!share) throw new AppError('Share link not found', 404, 'SHARE_NOT_FOUND');
    if (share.active) await db('note_shares').where({ id: shareId }).update({ active: false, revoked_at: new Date(), revoked_by: userId });
    return { id: shareId, active: false };
  },

  async getPublicShare(token) {
    const share = await db('note_shares as s')
      .join('notes as n', 'n.id', 's.note_id')
      .join('users as u', 'u.id', 's.user_id')
      .where('s.token', token)
      .andWhere('s.active', true)
      .whereNull('s.revoked_at')
      .whereNull('n.deleted_at')
      .select('s.*', 'n.title', 'n.content', 'n.updated_at', 'u.name as author_name')
      .first();
    if (!share) throw new AppError('Share link not found or no longer active', 404, 'SHARE_NOT_FOUND');
    await db('note_shares').where({ id: share.id }).increment('views', 1);
    return publicShareDto(share);
  },

  async reportPublicShare(token, { reason, details }, ip) {
    const share = await db('note_shares as s')
      .join('notes as n', 'n.id', 's.note_id')
      .where('s.token', token)
      .andWhere('s.active', true)
      .whereNull('s.revoked_at')
      .whereNull('n.deleted_at')
      .select('s.id')
      .first();
    if (!share) throw new AppError('Share link not found or no longer active', 404, 'SHARE_NOT_FOUND');
    const [id] = await db('note_reports').insert({
      note_share_id: share.id,
      reporter_ip_hash: hashIp(ip),
      reason,
      details: details ?? '',
      status: 'open',
    });
    logger.info({ event: 'report.created', reportId: id, shareId: share.id }, 'public report submitted');
    return { id, reported: true };
  },

  async adminListShares(query = {}) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 25));
    const base = db('note_shares as s')
      .join('notes as n', 'n.id', 's.note_id')
      .join('users as u', 'u.id', 's.user_id')
      .where('s.active', true)
      .whereNull('s.revoked_at');
    const [{ total }] = await base.clone().count({ total: '*' });
    const rows = await base.clone()
      .select('s.*', 'n.title as note_title', 'u.name as owner_name', 'u.email as owner_email')
      .orderBy('s.created_at', 'desc').orderBy('s.id', 'desc')
      .limit(limit).offset((page - 1) * limit);
    const totalNum = Number(total);
    return {
      shares: rows.map((row) => ({
        id: row.id,
        noteId: row.note_id,
        noteTitle: row.note_title,
        owner: { id: row.user_id, name: row.owner_name, email: row.owner_email },
        token: row.token,
        url: `${env.clientUrl}/s/${row.token}`,
        views: row.views ?? 0,
        createdAt: row.created_at,
      })),
      pagination: { page, limit, total: totalNum, hasMore: page * limit < totalNum, totalPages: Math.max(1, Math.ceil(totalNum / limit)) },
    };
  },

  async adminRevokeShare(actor, shareId, req = null) {
    const share = await db('note_shares').where({ id: shareId }).first();
    if (!share) throw new AppError('Share link not found', 404, 'SHARE_NOT_FOUND');
    if (share.active) {
      await db.transaction(async (trx) => {
        await trx('note_shares').where({ id: shareId }).update({ active: false, revoked_at: new Date(), revoked_by: actor.id });
        await auditService.log({
          actorId: actor.id,
          actorRole: actor.role,
          action: 'share.revoked',
          targetType: 'share',
          targetId: shareId,
          metadata: { noteId: share.note_id, ownerId: share.user_id },
        }, { trx, req });
      });
    }
    return { id: shareId, active: false };
  },
};

export default shareService;
