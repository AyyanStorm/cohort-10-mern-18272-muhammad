import { db } from '../config/db.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import adminUserService from './adminUserService.js';
import auditService from './auditService.js';
import mailer from './mailer.js';
import notificationRepository from '../repositories/notificationRepository.js';
import settingsService from './settingsService.js';

const GRANT_TTL_MS = 30 * 60 * 1000;

function grantDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    adminId: row.admin_id,
    targetUserId: row.target_user_id,
    reason: row.reason,
    grantedAt: row.granted_at,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at ?? null,
    userNotifiedAt: row.user_notified_at ?? null,
  };
}

async function activeGrantFor(adminId, targetUserId) {
  if (await settingsService.isSupportAccessDisabled()) {
    throw new AppError('Support access is disabled globally by the super admin.', 403, 'SUPPORT_ACCESS_DISABLED');
  }
  const grant = await db('support_access_grants')
    .where({ admin_id: adminId, target_user_id: targetUserId })
    .whereNull('revoked_at')
    .andWhere('expires_at', '>', new Date())
    .orderBy('granted_at', 'desc')
    .first();
  if (!grant) throw new AppError('An active support access grant is required for this user.', 403, 'SUPPORT_ACCESS_REQUIRED');
  return grant;
}

export const supportAccessService = {
  async requestAccess(actor, targetUserId, payload = {}, req = null) {
    if (await settingsService.isSupportAccessDisabled()) {
      throw new AppError('Support access is disabled globally by the super admin.', 403, 'SUPPORT_ACCESS_DISABLED');
    }
    await adminUserService.verifyStepUp(actor.id, payload.password);
    if (Number(actor.id) === Number(targetUserId)) throw new AppError('You cannot request support access to your own account.', 403, 'SELF_ACTION_FORBIDDEN');
    const reason = String(payload.reason || '').trim();
    if (reason.length < 20) throw new AppError('A reason of at least 20 characters is required.', 400, 'SUPPORT_REASON_TOO_SHORT');
    const target = await db('users').where({ id: targetUserId }).first();
    if (!target) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    if (target.status === 'deleted') throw new AppError('User is deleted', 400, 'USER_DELETED');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + GRANT_TTL_MS);
    const message = `An administrator accessed your notes for support. Reason: ${reason}`;
    const grant = await db.transaction(async (trx) => {
      const [id] = await trx('support_access_grants').insert({
        admin_id: actor.id,
        target_user_id: targetUserId,
        reason,
        granted_at: now,
        expires_at: expiresAt,
        user_notified_at: now,
      });
      await notificationRepository.create({
        userId: targetUserId,
        type: 'support_access',
        title: 'Support access notice',
        body: message,
        metadata: { grantId: id, expiresAt: expiresAt.toISOString() },
        channels: ['in_app'],
      }, trx);
      await auditService.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'support_access.granted',
        targetType: 'user',
        targetId: targetUserId,
        metadata: { grantId: id, reason, expiresAt: expiresAt.toISOString() },
      }, { trx, req });
      return trx('support_access_grants').where({ id }).first();
    });
    let email = { delivered: false, reason: 'mail not attempted' };
    try {
      email = await mailer.sendSupportAccessEmail({ to: target.email, reason, expiresAt });
    } catch (error) {
      logger.error({ event: 'support_access.email_failed', targetUserId, err: error }, 'support access email failed');
    }
    logger.info({ event: 'support_access.granted', actorId: actor.id, targetUserId, grantId: grant.id, expiresAt }, 'support access granted');
    return { grant: grantDto(grant), notification: { message }, emailDelivered: Boolean(email?.delivered) };
  },

  async revokeAccess(actor, grantId, req = null) {
    const grant = await db('support_access_grants').where({ id: grantId }).first();
    if (!grant) throw new AppError('Support access grant not found', 404, 'GRANT_NOT_FOUND');
    if (Number(grant.admin_id) !== Number(actor.id) && actor.role !== 'super_admin') throw new AppError('You can only revoke your own support access grants.', 403, 'GRANT_FORBIDDEN');
    if (!grant.revoked_at) {
      await db.transaction(async (trx) => {
        await trx('support_access_grants').where({ id: grantId }).update({ revoked_at: new Date() });
        await auditService.log({ actorId: actor.id, actorRole: actor.role, action: 'support_access.revoked', targetType: 'user', targetId: grant.target_user_id, metadata: { grantId } }, { trx, req });
      });
    }
    return { grant: grantDto({ ...grant, revoked_at: grant.revoked_at ?? new Date() }) };
  },

  async listNotes(actor, targetUserId, _req = null) {
    const grant = await activeGrantFor(actor.id, targetUserId);
    const target = await db('users').where({ id: targetUserId }).first('id', 'name', 'email', 'role', 'status');
    if (!target) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    const notes = await db('notes').where({ user_id: targetUserId }).whereNull('deleted_at').orderBy('updated_at', 'desc').select('id', 'title', 'updated_at', 'created_at');
    return {
      grant: grantDto(grant),
      user: target,
      notes: notes.map((n) => ({ id: n.id, title: n.title, updatedAt: n.updated_at, createdAt: n.created_at })),
    };
  },

  async getNote(actor, targetUserId, noteId, req = null) {
    const grant = await activeGrantFor(actor.id, targetUserId);
    const note = await db('notes').where({ id: noteId, user_id: targetUserId }).whereNull('deleted_at').first();
    if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
    await auditService.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'support_access.note_viewed',
      targetType: 'note',
      targetId: noteId,
      metadata: { grantId: grant.id, targetUserId },
    }, { req });
    return {
      grant: grantDto(grant),
      note: { id: note.id, title: note.title, content: note.content, createdAt: note.created_at, updatedAt: note.updated_at, readOnly: true },
    };
  },

  async ownAccessLog(userId) {
    const rows = await db('support_access_grants as g')
      .join('users as a', 'a.id', 'g.admin_id')
      .where('g.target_user_id', userId)
      .orderBy('g.granted_at', 'desc')
      .select('g.id', 'g.granted_at', 'g.expires_at', 'g.revoked_at', 'g.reason', 'a.role as admin_role');
    return rows.map((row) => ({ id: row.id, date: row.granted_at, adminRole: row.admin_role, reason: row.reason, expiresAt: row.expires_at, revokedAt: row.revoked_at ?? null }));
  },
};

export default supportAccessService;
