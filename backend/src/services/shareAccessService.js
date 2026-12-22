import { db } from '../config/db.js';
import { AppError } from '../utils/AppError.js';

export const SHARE_RESOURCE_TYPES = ['note', 'folder', 'workspace'];
export const SHARE_ROLES = ['viewer', 'editor', 'admin'];
const RANK = { viewer: 1, editor: 2, admin: 3, owner: 4 };

function normalizeType(type) {
  const value = String(type || '').toLowerCase();
  if (!SHARE_RESOURCE_TYPES.includes(value)) {
    throw new AppError('Unsupported share resource type', 400, 'INVALID_SHARE_RESOURCE');
  }
  return value;
}

function rank(role) {
  return RANK[role] || 0;
}

async function loadResource(type, id, trx = db) {
  if (type === 'note') {
    return trx('notes')
      .select('id', 'user_id', 'workspace_id', 'folder_id', 'title', 'content', 'updated_at', 'deleted_at')
      .where({ id })
      .first();
  }
  if (type === 'folder') {
    return trx('folders').select('id', 'user_id', 'workspace_id', 'name').where({ id }).first();
  }
  return trx('workspaces').select('id', 'user_id', 'name').where({ id }).first();
}

async function directRole(userId, type, resourceId, trx = db) {
  const row = await trx('resource_shares')
    .where({
      resource_type: type,
      resource_id: resourceId,
      grantee_user_id: userId,
    })
    .whereNull('revoked_at')
    .first();
  return row?.role || null;
}

/**
 * Resolves a user's effective role on a note, folder or workspace.
 * Ownership comes from the resource row; collaborators get direct grants and
 * inherit folder/workspace grants down to notes. Never trusts a client role.
 */
export async function resolveResourceAccess(userId, type, resourceId, trx = db) {
  const resourceType = normalizeType(type);
  const resource = await loadResource(resourceType, resourceId, trx);
  if (!resource) return null;
  if (resource.deleted_at) return null;

  if (Number(resource.user_id) === Number(userId)) {
    return { role: 'owner', ownerId: resource.user_id, resourceType, resourceId: resource.id, resource };
  }

  const grants = [];
  const direct = await directRole(userId, resourceType, resource.id, trx);
  if (direct) grants.push(direct);

  if (resourceType === 'note' && resource.folder_id) {
    const folderRole = await directRole(userId, 'folder', resource.folder_id, trx);
    if (folderRole) grants.push(folderRole);
  }
  if ((resourceType === 'note' || resourceType === 'folder') && resource.workspace_id) {
    const workspaceRole = await directRole(userId, 'workspace', resource.workspace_id, trx);
    if (workspaceRole) grants.push(workspaceRole);
  }

  if (grants.length === 0) return null;
  const role = grants.sort((a, b) => rank(b) - rank(a))[0];
  return { role, ownerId: resource.user_id, resourceType, resourceId: resource.id, resource };
}

export function hasShareRole(actual, minimum) {
  return rank(actual) >= rank(minimum);
}

export async function assertResourceAccess(userId, type, resourceId, minimum = 'viewer', trx = db) {
  const access = await resolveResourceAccess(userId, type, resourceId, trx);
  if (!access) throw new AppError('Shared item not found', 404, 'SHARE_RESOURCE_NOT_FOUND');
  if (!hasShareRole(access.role, minimum)) {
    throw new AppError('You do not have permission to access this shared item', 403, 'SHARE_FORBIDDEN');
  }
  return access;
}

export async function assertResourceOwner(userId, type, resourceId, trx = db) {
  return assertResourceAccess(userId, type, resourceId, 'owner', trx);
}

export default {
  SHARE_RESOURCE_TYPES,
  SHARE_ROLES,
  resolveResourceAccess,
  assertResourceAccess,
  assertResourceOwner,
  hasShareRole,
};
