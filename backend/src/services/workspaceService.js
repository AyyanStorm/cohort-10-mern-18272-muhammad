import workspaceRepository from '../repositories/workspaceRepository.js';
import { AppError } from '../utils/AppError.js';
import { WORKSPACE_TYPES } from '../validators/workspace.js';

const MAX_WORKSPACES_PER_USER = 20;
const MANAGE_ROLES = new Set(['owner', 'admin']);

function parseWorkspaceId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError('Invalid workspace id', 400, 'INVALID_WORKSPACE_ID');
  }
  return id;
}

function assertValidType(type) {
  if (!WORKSPACE_TYPES.includes(type)) {
    throw new AppError('Invalid workspace type', 400, 'INVALID_WORKSPACE_TYPE');
  }
}

async function ensureDefaultWorkspace(userId) {
  let workspace = await workspaceRepository.findDefaultForUser(userId);
  if (workspace) return workspace;

  const existing = await workspaceRepository.listForUser(userId);
  if (existing.length > 0) {
    // Recovery for legacy rows: preserve the oldest membership as the fallback.
    return existing[0];
  }

  return workspaceRepository.create({
    userId,
    name: 'Personal',
    type: 'personal',
    isDefault: true,
  });
}

async function resolveActiveWorkspace(userId, rawHeader) {
  const fallback = await ensureDefaultWorkspace(userId);
  if (rawHeader === undefined || rawHeader === null || String(rawHeader).trim() === '') {
    return fallback;
  }

  const id = parseWorkspaceId(String(rawHeader).trim());
  const workspace = await workspaceRepository.findForUser(id, userId);
  if (!workspace) {
    throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
  }
  return workspace;
}

async function list(userId) {
  await ensureDefaultWorkspace(userId);
  const workspaces = await workspaceRepository.listForUser(userId);
  const defaultWorkspace = workspaces.find((workspace) => workspace.isDefault) ?? workspaces[0] ?? null;
  return { workspaces, defaultWorkspaceId: defaultWorkspace?.id ?? null };
}

async function create(userId, payload) {
  await ensureDefaultWorkspace(userId);
  const existing = await workspaceRepository.listForUser(userId);
  if (existing.length >= MAX_WORKSPACES_PER_USER) {
    throw new AppError(
      `You can create up to ${MAX_WORKSPACES_PER_USER} workspaces`,
      400,
      'WORKSPACE_LIMIT',
    );
  }

  const name = payload.name.trim();
  const type = payload.type ?? 'personal';
  assertValidType(type);
  if (existing.some((workspace) => workspace.name.toLowerCase() === name.toLowerCase())) {
    throw new AppError('A workspace with that name already exists', 409, 'WORKSPACE_NAME_TAKEN');
  }

  return workspaceRepository.create({ userId, name, type, isDefault: existing.length === 0 });
}

async function update(userId, rawId, payload) {
  const id = parseWorkspaceId(rawId);
  const workspace = await workspaceRepository.findForUser(id, userId);
  if (!workspace) {
    throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
  }
  if (!MANAGE_ROLES.has(workspace.role)) {
    throw new AppError('You do not have permission to edit this workspace', 403, 'FORBIDDEN');
  }

  const patch = {};
  if (payload.name !== undefined) patch.name = payload.name.trim();
  if (payload.type !== undefined) {
    assertValidType(payload.type);
    patch.type = payload.type;
  }

  if (patch.name) {
    const all = await workspaceRepository.listForUser(userId);
    if (
      all.some(
        (item) =>
          item.id !== id && item.name.toLowerCase() === patch.name.toLowerCase(),
      )
    ) {
      throw new AppError('A workspace with that name already exists', 409, 'WORKSPACE_NAME_TAKEN');
    }
  }

  await workspaceRepository.update(id, patch);
  return workspaceRepository.findForUser(id, userId);
}

async function remove(userId, rawId) {
  const id = parseWorkspaceId(rawId);
  const workspace = await workspaceRepository.findForUser(id, userId);
  if (!workspace) {
    throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
  }
  if (!MANAGE_ROLES.has(workspace.role)) {
    throw new AppError('You do not have permission to delete this workspace', 403, 'FORBIDDEN');
  }
  if (workspace.isDefault) {
    throw new AppError('Your default workspace cannot be deleted', 400, 'WORKSPACE_DEFAULT');
  }

  const all = await workspaceRepository.listForUser(userId);
  if (all.length <= 1) {
    throw new AppError('You need at least one workspace', 400, 'WORKSPACE_LAST');
  }

  await workspaceRepository.remove(id);
  return true;
}

export const workspaceService = {
  ensureDefaultWorkspace,
  resolveActiveWorkspace,
  list,
  create,
  update,
  remove,
  MAX_WORKSPACES_PER_USER,
};

export default workspaceService;
