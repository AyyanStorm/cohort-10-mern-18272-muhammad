import { db } from '../config/db.js';
import { logger } from '../config/logger.js';
import { hasPermission } from '../config/permissions.js';
import { invalidateUserAuthCache } from '../middlewares/authCache.js';
import adminUserRepository, { toAdminUser, toBasicUser } from '../repositories/adminUserRepository.js';
import sessionRepository from '../repositories/sessionRepository.js';
import userRepository from '../repositories/userRepository.js';
import storageProvider from '../storage/index.js';
import { AppError } from '../utils/AppError.js';
import { verifyPassword } from '../utils/password.js';
import accessControl from './accessControl.js';
import auditService from './auditService.js';
import authService from './authService.js';
import { enqueue, registerHandler } from './jobQueue.js';

const PURGE_JOB_TYPE = 'admin.purge_user';
const PURGE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

async function requireTarget(id) {
  const target = await adminUserRepository.findRawById(id);
  if (!target) throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  return target;
}

async function verifyStepUp(actorId, password) {
  if (!password) throw new AppError('Re-enter your password to confirm this change', 401, 'STEP_UP_REQUIRED');
  const actor = await userRepository.findByIdWithPassword(actorId);
  if (!actor) throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
  const matches = await verifyPassword(password, actor.password_hash);
  if (!matches) throw new AppError('Password confirmation failed', 403, 'INVALID_STEP_UP_PASSWORD');
  return actor;
}

async function revokeAllTokens(targetId, trx) {
  await sessionRepository.revokeAllForUser(targetId, trx);
  await db('users').where({ id: targetId }).update({ token_version: db.raw('token_version + 1') }).transacting(trx);
}

async function writeAudit(entry, { trx, req, actor }) {
  await auditService.log({
    actorId: actor.id,
    actorRole: actor.role,
    targetType: 'user',
    targetId: entry.targetId,
    action: entry.action,
    metadata: entry.metadata ?? null,
  }, { trx, req });
}

async function purgeDeletedUser(userId, { now = new Date() } = {}) {
  const row = await db('users').where({ id: userId }).first();
  if (!row) return { purged: false, reason: 'missing' };
  if (row.status !== 'deleted' || !row.deleted_at || new Date(row.deleted_at).getTime() + PURGE_AFTER_MS > now.getTime()) {
    return { purged: false, reason: 'not_due' };
  }
  const files = await db('note_attachments').where({ user_id: userId }).pluck('file_path');
  const inboxFiles = await db('inbox_items').where({ user_id: userId }).whereNotNull('file_path').pluck('file_path');
  await db.transaction(async (trx) => {
    await auditService.log({
      actorId: null,
      actorRole: 'system',
      action: 'user.purged',
      targetType: 'user',
      targetId: userId,
      metadata: { deletedAt: row.deleted_at },
    }, { trx });
    await trx('users').where({ id: userId }).del();
  });
  for (const filePath of [...files, ...inboxFiles]) {
    try { await storageProvider.remove(filePath); } catch { /* best effort cleanup */ }
  }
  invalidateUserAuthCache(userId);
  logger.info({ event: 'admin.user_purged', userId }, 'deleted user purged after retention window');
  return { purged: true };
}

registerHandler(PURGE_JOB_TYPE, async (payload) => purgeDeletedUser(Number(payload?.userId)));

export const adminUserService = {
  async listUsers(actor, query = {}) {
    return adminUserRepository.list({ ...query, page: Math.max(1, Number(query.page) || 1), limit: Math.min(100, Math.max(1, Number(query.limit) || 25)) });
  },

  async getUser(actor, id) {
    const target = await requireTarget(id);
    if (!hasPermission(actor.role, 'users:read_full_metadata')) {
      return { user: toBasicUser(target), metadata: null };
    }
    const metadata = await adminUserRepository.metadata(id);
    return { user: toAdminUser(target), metadata };
  },

  async changeRole(actor, id, payload, req = null) {
    await verifyStepUp(actor.id, payload.password);
    const target = await requireTarget(id);
    accessControl.assertCanSetRole(actor, target, payload.role);
    if ((payload.role === 'admin' || payload.role === 'super_admin') && !hasPermission(actor.role, 'users:set_role_privileged')) {
      throw new AppError('Only a super admin can grant admin or super admin roles', 403, 'ROLE_GRANT_FORBIDDEN');
    }
    if (target.role === 'super_admin' && payload.role !== 'super_admin') {
      await accessControl.assertNotLastSuperAdmin(target, 'demoted');
    }
    const updated = await db.transaction(async (trx) => {
      const user = await adminUserRepository.update(id, { role: payload.role }, trx);
      await revokeAllTokens(id, trx);
      await writeAudit({ action: 'user.role_changed', targetId: id, metadata: { from: target.role, to: payload.role } }, { trx, req, actor });
      return user;
    });
    invalidateUserAuthCache(id);
    logger.info({ event: 'admin.role_changed', actorId: actor.id, userId: id, from: target.role, to: payload.role }, 'user role changed');
    return { user: updated };
  },

  async suspendUser(actor, id, payload, req = null) {
    const target = await requireTarget(id);
    if (target.status === 'deleted') throw new AppError('Restore the account before suspending it', 400, 'USER_DELETED');
    accessControl.assertCanManageUser(actor, target, 'suspend');
    const now = new Date();
    let until = target.suspended_until ?? null;
    if (payload.until !== undefined) until = payload.until ? new Date(payload.until) : null;
    accessControl.assertCanSuspend(actor, target, until, now);
    const reason = String(payload.reason || '').trim();
    if (reason.length < 2) throw new AppError('A suspension reason is required', 400, 'SUSPEND_REASON_REQUIRED');
    const updated = await db.transaction(async (trx) => {
      const user = await adminUserRepository.update(id, { status: 'suspended', suspended_until: until, suspended_reason: reason }, trx);
      await revokeAllTokens(id, trx);
      await writeAudit({ action: 'user.suspended', targetId: id, metadata: { reason, until } }, { trx, req, actor });
      return user;
    });
    invalidateUserAuthCache(id);
    logger.info({ event: 'admin.user_suspended', actorId: actor.id, userId: id }, 'user suspended');
    return { user: updated };
  },

  async unsuspendUser(actor, id, req = null) {
    const target = await requireTarget(id);
    if (target.status === 'deleted') throw new AppError('Restore the account before unsuspending it', 400, 'USER_DELETED');
    accessControl.assertCanManageUser(actor, target, 'unsuspend');
    const updated = await db.transaction(async (trx) => {
      const user = await adminUserRepository.update(id, { status: 'active', suspended_until: null, suspended_reason: null }, trx);
      await writeAudit({ action: 'user.unsuspended', targetId: id, metadata: {} }, { trx, req, actor });
      return user;
    });
    invalidateUserAuthCache(id);
    return { user: updated };
  },

  async forceLogout(actor, id, req = null) {
    const target = await requireTarget(id);
    accessControl.assertCanManageUser(actor, target, 'sign out');
    const result = await db.transaction(async (trx) => {
      await revokeAllTokens(id, trx);
      await writeAudit({ action: 'user.force_logout', targetId: id, metadata: {} }, { trx, req, actor });
      return true;
    });
    invalidateUserAuthCache(id);
    return { id, loggedOut: result };
  },

  async forcePasswordReset(actor, id, req = null) {
    const target = await requireTarget(id);
    accessControl.assertCanManageUser(actor, target, 'reset the password of');
    if (target.status === 'deleted') throw new AppError('User is deleted', 400, 'USER_DELETED');
    const email = target.email;
    await db.transaction(async (trx) => {
      await writeAudit({ action: 'user.force_password_reset', targetId: id, metadata: { email } }, { trx, req, actor });
    });
    await authService.forgotPassword({ email });
    logger.info({ event: 'admin.password_reset_forced', actorId: actor.id, userId: id }, 'password reset requested by admin');
    return { id, requested: true };
  },

  async setLimits(actor, id, payload, req = null) {
    const target = await requireTarget(id);
    accessControl.assertCanManageUser(actor, target, 'change the limits of');
    if (payload.password) await verifyStepUp(actor.id, payload.password);
    const patch = {};
    if (payload.ai_daily_limit !== undefined) patch.ai_daily_limit = payload.ai_daily_limit;
    if (payload.storage_limit_mb !== undefined) patch.storage_limit_mb = payload.storage_limit_mb;
    const updated = await db.transaction(async (trx) => {
      const user = await adminUserRepository.update(id, patch, trx);
      await writeAudit({ action: 'user.limits_updated', targetId: id, metadata: { ai_daily_limit: patch.ai_daily_limit, storage_limit_mb: patch.storage_limit_mb } }, { trx, req, actor });
      return user;
    });
    return { user: updated };
  },

  async setFeatureFlags(actor, id, payload, req = null) {
    const target = await requireTarget(id);
    accessControl.assertCanManageUser(actor, target, 'change the feature flags of');
    const existing = target.feature_flags ? (typeof target.feature_flags === 'string' ? JSON.parse(target.feature_flags) : target.feature_flags) : {};
    const next = { ...existing };
    for (const [key, value] of Object.entries(payload.feature_flags || {})) {
      if (value === null) delete next[key];
      else next[key] = value;
    }
    const updated = await db.transaction(async (trx) => {
      const user = await adminUserRepository.update(id, { feature_flags: next }, trx);
      await writeAudit({ action: 'user.flags_updated', targetId: id, metadata: { keys: Object.keys(payload.feature_flags || {}) } }, { trx, req, actor });
      return user;
    });
    return { user: updated };
  },

  async deleteUser(actor, id, payload = {}, req = null) {
    await verifyStepUp(actor.id, payload.password);
    const target = await requireTarget(id);
    accessControl.assertCanManageUser(actor, target, 'delete');
    await accessControl.assertNotLastSuperAdmin(target, 'deleted');
    if (target.status === 'deleted') throw new AppError('User is already deleted', 409, 'USER_ALREADY_DELETED');
    const deletedAt = new Date();
    const purgeAt = new Date(deletedAt.getTime() + PURGE_AFTER_MS);
    await db.transaction(async (trx) => {
      await adminUserRepository.update(id, { status: 'deleted', deleted_at: deletedAt, suspended_until: null, suspended_reason: null }, trx);
      await revokeAllTokens(id, trx);
      await writeAudit({ action: 'user.deleted', targetId: id, metadata: { reason: payload.reason || '', purgeAt } }, { trx, req, actor });
      await enqueue(PURGE_JOB_TYPE, { userId: id }, { runAfter: purgeAt, database: trx, userId: actor.id });
    });
    invalidateUserAuthCache(id);
    logger.info({ event: 'admin.user_deleted', actorId: actor.id, userId: id, purgeAt }, 'user soft deleted');
    return { id, deletedAt, purgeAt };
  },

  async restoreUser(actor, id, req = null) {
    const target = await requireTarget(id);
    accessControl.assertCanManageUser(actor, target, 'restore');
    if (target.status !== 'deleted') throw new AppError('User is not deleted', 409, 'USER_NOT_DELETED');
    if (!target.deleted_at || new Date(target.deleted_at).getTime() + PURGE_AFTER_MS < Date.now()) {
      throw new AppError('The 30-day restore window has passed', 410, 'RESTORE_WINDOW_EXPIRED');
    }
    const updated = await db.transaction(async (trx) => {
      const user = await adminUserRepository.update(id, { status: 'active', deleted_at: null, suspended_until: null, suspended_reason: null }, trx);
      await writeAudit({ action: 'user.restored', targetId: id, metadata: {} }, { trx, req, actor });
      return user;
    });
    invalidateUserAuthCache(id);
    return { user: updated };
  },

  async purgeDeletedUser(userId, options) {
    return purgeDeletedUser(userId, options);
  },

  verifyStepUp,
};

export default adminUserService;
