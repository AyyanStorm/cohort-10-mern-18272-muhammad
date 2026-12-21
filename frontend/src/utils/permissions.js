// Cosmetic mirror of backend/src/config/permissions.js. The server enforces all
// authorization; this only decides which controls are worth rendering.
export const ROLE_ORDER = ['user', 'moderator', 'admin', 'super_admin'];
export const ROLE_LABELS = { user: 'User', moderator: 'Moderator', admin: 'Admin', super_admin: 'Super admin' };

const USER = ['notes:own:*', 'tags:own:*', 'folders:own:*', 'share:own:*', 'ai:use', 'profile:own:*', 'data:export_import_own'];
const MODERATOR = [...USER, 'reports:read', 'reports:resolve', 'shares:revoke_any', 'users:warn', 'users:suspend_temp', 'users:read_basic', 'auditlog:read_own'];
const ADMIN = [...MODERATOR, 'users:read_full_metadata', 'users:set_role', 'users:suspend', 'users:unsuspend', 'users:force_logout', 'users:force_password_reset', 'users:delete', 'users:set_quota', 'users:set_feature_flags', 'stats:read', 'jobs:read', 'announcements:manage', 'auditlog:read_all', 'support_access:request'];
const SUPER = [...ADMIN, 'users:set_role_privileged', 'settings:manage', 'auditlog:export', 'support_access:disable_globally'];

const PERMISSIONS = { user: USER, moderator: MODERATOR, admin: ADMIN, super_admin: SUPER };

export function hasPermission(role, permission) {
  return (PERMISSIONS[role] || []).includes(permission);
}

export function isModeratorPlus(role) {
  return ROLE_ORDER.indexOf(role) >= ROLE_ORDER.indexOf('moderator');
}

export function canManageUser(actorRole, targetRole) {
  return ROLE_ORDER.indexOf(actorRole) > ROLE_ORDER.indexOf(targetRole);
}
