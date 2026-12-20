// Central role/permission map. Role checks and feature gates read from here so
// authorization rules are never scattered through controllers.

export const ROLES = ['user', 'moderator', 'admin', 'super_admin'];
export const ROLE_LEVEL = Object.freeze({ user: 0, moderator: 1, admin: 2, super_admin: 3 });

const USER_PERMISSIONS = [
  'notes:own:*',
  'tags:own:*',
  'folders:own:*',
  'share:own:*',
  'ai:use',
  'profile:own:*',
  'data:export_import_own',
];

const MODERATOR_PERMISSIONS = [
  ...USER_PERMISSIONS,
  'reports:read',
  'reports:resolve',
  'shares:revoke_any',
  'users:warn',
  'users:suspend_temp',
  'users:read_basic',
  'auditlog:read_own',
];

const ADMIN_PERMISSIONS = [
  ...MODERATOR_PERMISSIONS,
  'users:read_full_metadata',
  'users:set_role',
  'users:suspend',
  'users:unsuspend',
  'users:force_logout',
  'users:force_password_reset',
  'users:delete',
  'users:set_quota',
  'users:set_feature_flags',
  'stats:read',
  'jobs:read',
  'announcements:manage',
  'auditlog:read_all',
  'support_access:request',
];

const SUPER_ADMIN_PERMISSIONS = [
  ...ADMIN_PERMISSIONS,
  'users:set_role_privileged',
  'settings:manage',
  'auditlog:export',
  'support_access:disable_globally',
];

export const ROLE_PERMISSIONS = Object.freeze({
  user: Object.freeze(USER_PERMISSIONS),
  moderator: Object.freeze(MODERATOR_PERMISSIONS),
  admin: Object.freeze(ADMIN_PERMISSIONS),
  super_admin: Object.freeze(SUPER_ADMIN_PERMISSIONS),
});

export const ADMIN_PERMISSION_NAMES = Object.freeze([
  ...new Set(ADMIN_PERMISSIONS.flatMap((role) => ROLE_PERMISSIONS[role])),
]);

export function isValidRole(role) {
  return ROLES.includes(role);
}

export function roleLevel(role) {
  return ROLE_LEVEL[role] ?? -1;
}

export function permissionsFor(role) {
  return ROLE_PERMISSIONS[role] ?? [];
}

export function hasPermission(role, permission) {
  if (!role || !permission) return false;
  return permissionsFor(role).includes(permission) || permissionsFor(role).includes(`${permission}:*`);
}

export function hasRoleAtLeast(role, minimumRole) {
  return isValidRole(role) && isValidRole(minimumRole) && roleLevel(role) >= roleLevel(minimumRole);
}

export function isAdminRole(role) {
  return hasRoleAtLeast(role, 'moderator');
}

export default {
  ROLES,
  ROLE_LEVEL,
  ROLE_PERMISSIONS,
  isValidRole,
  roleLevel,
  permissionsFor,
  hasPermission,
  hasRoleAtLeast,
  isAdminRole,
};
