import { db } from '../config/db.js';
import { hasPermission, roleLevel, ROLES } from '../config/permissions.js';
import { AppError } from '../utils/AppError.js';

export function isSuspensionActive(user, now = new Date()) {
  if (!user || user.status !== 'suspended') return false;
  if (!user.suspended_until) return true;
  return new Date(user.suspended_until).getTime() > now.getTime();
}

export function assertNotSelf(actor, targetId, action = 'modify') {
  if (Number(actor.id) === Number(targetId)) {
    throw new AppError(`You cannot ${action} your own account`, 403, 'SELF_ACTION_FORBIDDEN');
  }
}

export function assertStrictlyLowerRole(actorRole, targetRole, action = 'modify') {
  if (!ROLES.includes(actorRole) || !ROLES.includes(targetRole) || roleLevel(actorRole) <= roleLevel(targetRole)) {
    throw new AppError(`You do not have permission to ${action} this user`, 403, 'ROLE_HIERARCHY_FORBIDDEN');
  }
}

export function assertCanManageUser(actor, target, action = 'modify') {
  assertNotSelf(actor, target.id, action);
  assertStrictlyLowerRole(actor.role, target.role, action);
}

export function assertCanSetRole(actor, target, newRole) {
  if (!hasPermission(actor.role, 'users:set_role')) throw new AppError('You do not have permission to change roles', 403, 'ROLE_GRANT_FORBIDDEN');
  assertNotSelf(actor, target.id, 'change the role of');
  assertStrictlyLowerRole(actor.role, target.role, 'change the role of');
  if (!ROLES.includes(newRole)) throw new AppError('Invalid role', 400, 'INVALID_ROLE');
  if (newRole === target.role) throw new AppError('The user already has that role', 400, 'ROLE_UNCHANGED');
  if ((newRole === 'admin' || newRole === 'super_admin') && actor.role !== 'super_admin') {
    throw new AppError('Only a super admin can grant admin or super admin roles', 403, 'ROLE_GRANT_FORBIDDEN');
  }
  if (newRole === 'super_admin' && !hasPermission(actor.role, 'users:set_role_privileged')) {
    throw new AppError('Only a super admin can grant super admin', 403, 'ROLE_GRANT_FORBIDDEN');
  }
}

export function assertCanSuspend(actor, target, until = null, now = new Date()) {
  assertCanManageUser(actor, target, 'suspend');
  if (actor.role === 'moderator') {
    if (!hasPermission(actor.role, 'users:suspend_temp') || hasPermission(actor.role, 'users:suspend')) {
      // moderator only temporary suspensions
    }
    if (!until) throw new AppError('A moderator suspension must include an end date (max 7 days)', 400, 'SUSPEND_UNTIL_REQUIRED');
    const end = new Date(until);
    if (Number.isNaN(end.getTime()) || end.getTime() <= now.getTime()) throw new AppError('Suspension end must be in the future', 400, 'INVALID_SUSPEND_UNTIL');
    if (end.getTime() - now.getTime() > 7 * 24 * 60 * 60 * 1000) throw new AppError('Moderators can suspend for at most 7 days', 403, 'SUSPEND_TOO_LONG');
  }
  if (target.role === 'super_admin') throw new AppError('A super admin cannot be suspended', 403, 'SUPER_ADMIN_PROTECTED');
}

export async function assertNotLastSuperAdmin(target, action, trx = null) {
  if (target.role !== 'super_admin') return;
  const database = trx ?? db;
  const [{ count }] = await database('users').where({ role: 'super_admin', status: 'active' }).count({ count: '*' });
  if (Number(count) <= 1) throw new AppError(`The last remaining super admin cannot be ${action}`, 403, 'LAST_SUPER_ADMIN');
}

export function assertCanManageSettings(actor) {
  if (!hasPermission(actor.role, 'settings:manage')) throw new AppError('Only a super admin can manage settings', 403, 'FORBIDDEN');
}

export default {
  isSuspensionActive,
  assertNotSelf,
  assertStrictlyLowerRole,
  assertCanManageUser,
  assertCanSetRole,
  assertCanSuspend,
  assertNotLastSuperAdmin,
  assertCanManageSettings,
};
