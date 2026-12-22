import crypto from 'node:crypto';

import bcrypt from 'bcrypt';

import { db } from '../config/db.js';
import env from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import auditService from './auditService.js';
import mailer from './mailer.js';
import legacyShareService from './shareService.js';
import {
  SHARE_RESOURCE_TYPES,
  SHARE_ROLES,
  assertResourceAccess,
  assertResourceOwner,
} from './shareAccessService.js';

const INVITE_TTL_DAYS = 7;
const MAX_COLLABORATORS = 100;

function hashToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function normalizeType(type) {
  const value = String(type || '').toLowerCase();
  if (!SHARE_RESOURCE_TYPES.includes(value)) {
    throw new AppError('Unsupported share resource type', 400, 'INVALID_SHARE_RESOURCE');
  }
  return value;
}

function normalizeRole(role, { allowAdmin = true } = {}) {
  const value = String(role || 'viewer').toLowerCase();
  const allowed = allowAdmin ? SHARE_ROLES : ['viewer', 'editor'];
  if (!allowed.includes(value)) {
    throw new AppError('Invalid share role', 400, 'INVALID_SHARE_ROLE');
  }
  return value;
}

function parseExpiry(expiresAt) {
  if (!expiresAt) return null;
  const date = new Date(expiresAt);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
    throw new AppError('Share expiry must be a future date', 400, 'INVALID_SHARE_EXPIRY');
  }
  return date;
}

function linkDto(row) {
  return {
    id: row.id,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    role: row.role,
    hasPassword: Boolean(row.password_hash),
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    lastAccessedAt: row.last_accessed_at,
    accessCount: row.access_count ?? 0,
    createdAt: row.created_at,
  };
}

function grantDto(row) {
  return {
    id: row.id,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    role: row.role,
    user: { id: row.grantee_user_id, name: row.grantee_name, email: row.grantee_email },
    createdAt: row.created_at,
  };
}

function inviteDto(row) {
  return {
    id: row.id,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    email: row.email,
    role: row.role,
    expiresAt: row.expires_at,
    acceptedAt: row.accepted_at,
    createdAt: row.created_at,
  };
}

async function resourceLabel(access) {
  if (access.resourceType === 'note') return access.resource.title || 'Untitled note';
  if (access.resourceType === 'folder') return access.resource.name || 'Folder';
  return access.resource.name || 'Workspace';
}

async function loadSharedResource(type, id) {
  if (type === 'note') {
    const row = await db('notes as n')
      .join('users as u', 'u.id', 'n.user_id')
      .where('n.id', id)
      .whereNull('n.deleted_at')
      .select('n.id', 'n.title', 'n.content', 'n.updated_at', 'n.user_id', 'u.name as author_name')
      .first();
    if (!row) throw new AppError('Shared item not found', 404, 'SHARE_RESOURCE_NOT_FOUND');
    return {
      type: 'note',
      id: row.id,
      title: row.title,
      content: row.content,
      updatedAt: row.updated_at,
      author: { name: row.author_name },
    };
  }

  if (type === 'folder') {
    const folder = await db('folders as f')
      .join('users as u', 'u.id', 'f.user_id')
      .where('f.id', id)
      .select('f.id', 'f.name', 'f.user_id', 'u.name as author_name')
      .first();
    if (!folder) throw new AppError('Shared item not found', 404, 'SHARE_RESOURCE_NOT_FOUND');
    const notes = await db('notes')
      .where({ folder_id: folder.id, user_id: folder.user_id })
      .whereNull('deleted_at')
      .orderBy('updated_at', 'desc')
      .select('id', 'title', 'content', 'updated_at');
    return {
      type: 'folder',
      id: folder.id,
      name: folder.name,
      updatedAt: notes[0]?.updated_at || null,
      author: { name: folder.author_name },
      notes: notes.map((note) => ({ id: note.id, title: note.title, content: note.content, updatedAt: note.updated_at })),
    };
  }

  const workspace = await db('workspaces as w')
    .join('users as u', 'u.id', 'w.user_id')
    .where('w.id', id)
    .select('w.id', 'w.name', 'w.user_id', 'u.name as author_name')
    .first();
  if (!workspace) throw new AppError('Shared item not found', 404, 'SHARE_RESOURCE_NOT_FOUND');
  const notes = await db('notes')
    .where({ workspace_id: workspace.id, user_id: workspace.user_id })
    .whereNull('deleted_at')
    .orderBy('updated_at', 'desc')
    .select('id', 'title', 'content', 'updated_at');
  return {
    type: 'workspace',
    id: workspace.id,
    name: workspace.name,
    updatedAt: notes[0]?.updated_at || null,
    author: { name: workspace.author_name },
    notes: notes.map((note) => ({ id: note.id, title: note.title, content: note.content, updatedAt: note.updated_at })),
  };
}

export const sharingService = {
  async createLink(userId, input) {
    const resourceType = normalizeType(input.resourceType);
    const resourceId = Number(input.resourceId);
    await assertResourceOwner(userId, resourceType, resourceId);
    const role = normalizeRole(input.role, { allowAdmin: false });
    const expiresAt = parseExpiry(input.expiresAt);
    const password = input.password ? String(input.password) : '';
    const passwordHash = password ? await bcrypt.hash(password, 10) : null;
    const token = crypto.randomBytes(32).toString('hex');
    const [id] = await db('share_links').insert({
      owner_id: userId,
      resource_type: resourceType,
      resource_id: resourceId,
      token_hash: hashToken(token),
      role,
      password_hash: passwordHash,
      expires_at: expiresAt,
    });
    const row = await db('share_links').where({ id }).first();
    await auditService.log({
      actorId: userId,
      action: 'share.link_created',
      targetType: resourceType,
      targetId: resourceId,
      metadata: { linkId: id, role, hasPassword: Boolean(passwordHash), expiresAt },
    });
    logger.info({ event: 'share.link.created', userId, resourceType, resourceId, linkId: id }, 'share link created');
    return { link: { ...linkDto(row), url: `${env.clientUrl}/s/${token}`, token } };
  },

  async listLinks(userId, input) {
    const resourceType = normalizeType(input.resourceType);
    const resourceId = Number(input.resourceId);
    await assertResourceOwner(userId, resourceType, resourceId);
    const rows = await db('share_links')
      .where({ owner_id: userId, resource_type: resourceType, resource_id: resourceId })
      .whereNull('revoked_at')
      .orderBy('created_at', 'desc');
    return { links: rows.map(linkDto) };
  },

  async revokeLink(userId, linkId) {
    const link = await db('share_links').where({ id: linkId, owner_id: userId }).first();
    if (!link) throw new AppError('Share link not found', 404, 'SHARE_LINK_NOT_FOUND');
    if (!link.revoked_at) {
      await db('share_links').where({ id: linkId }).update({ revoked_at: new Date(), revoked_by: userId });
      await auditService.log({
        actorId: userId,
        action: 'share.link_revoked',
        targetType: link.resource_type,
        targetId: link.resource_id,
        metadata: { linkId },
      });
    }
    return { id: linkId, revoked: true };
  },

  async inviteCollaborator(userId, input) {
    const resourceType = normalizeType(input.resourceType);
    const resourceId = Number(input.resourceId);
    const access = await assertResourceOwner(userId, resourceType, resourceId);
    const role = normalizeRole(input.role);
    const email = String(input.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) throw new AppError('A valid email is required', 400, 'INVALID_EMAIL');
    const existingUser = await db('users').whereRaw('LOWER(email) = ?', [email]).first();
    if (existingUser?.id === userId) {
      throw new AppError('You cannot share an item with yourself', 400, 'SHARE_SELF');
    }

    if (existingUser) {
      const current = await db('resource_shares').where({
        resource_type: resourceType,
        resource_id: resourceId,
        grantee_user_id: existingUser.id,
      }).first();
      if (current) {
        await db('resource_shares').where({ id: current.id }).update({ role, revoked_at: null, owner_id: userId, updated_at: new Date() });
      } else {
        const [{ total }] = await db('resource_shares')
          .where({ resource_type: resourceType, resource_id: resourceId })
          .whereNull('revoked_at')
          .count({ total: '*' });
        if (Number(total) >= MAX_COLLABORATORS) {
          throw new AppError('This item has reached the collaborator limit', 400, 'SHARE_LIMIT_REACHED');
        }
        await db('resource_shares').insert({
          owner_id: userId,
          resource_type: resourceType,
          resource_id: resourceId,
          grantee_user_id: existingUser.id,
          role,
        });
      }
      const row = await db('resource_shares as rs')
        .join('users as u', 'u.id', 'rs.grantee_user_id')
        .where({ 'rs.resource_type': resourceType, 'rs.resource_id': resourceId, 'rs.grantee_user_id': existingUser.id })
        .select('rs.*', 'u.name as grantee_name', 'u.email as grantee_email')
        .first();
      await auditService.log({
        actorId: userId,
        action: 'share.collaborator_added',
        targetType: resourceType,
        targetId: resourceId,
        metadata: { granteeId: existingUser.id, role },
      });
      return { type: 'collaborator', collaborator: grantDto(row) };
    }

    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000);
    const [id] = await db('share_invites').insert({
      owner_id: userId,
      resource_type: resourceType,
      resource_id: resourceId,
      email,
      role,
      token_hash: hashToken(token),
      expires_at: expiresAt,
    });
    const row = await db('share_invites').where({ id }).first();
    const inviteUrl = `${env.clientUrl}/invite/${token}`;
    try {
      await mailer.sendShareInviteEmail({
        to: email,
        inviterName: access.resource?.title || 'A MemoSpace user',
        resourceLabel: await resourceLabel(access),
        role,
        inviteUrl,
      });
    } catch (error) {
      logger.warn({ event: 'share.invite.mail_failed', err: error, inviteId: id }, 'share invite email failed');
    }
    await auditService.log({
      actorId: userId,
      action: 'share.invite_created',
      targetType: resourceType,
      targetId: resourceId,
      metadata: { inviteId: id, email, role },
    });
    return { type: 'invite', invite: { ...inviteDto(row), url: inviteUrl, token } };
  },

  async listCollaborators(userId, input) {
    const resourceType = normalizeType(input.resourceType);
    const resourceId = Number(input.resourceId);
    await assertResourceOwner(userId, resourceType, resourceId);
    const grants = await db('resource_shares as rs')
      .join('users as u', 'u.id', 'rs.grantee_user_id')
      .where({ 'rs.resource_type': resourceType, 'rs.resource_id': resourceId })
      .whereNull('rs.revoked_at')
      .orderBy('rs.created_at', 'asc')
      .select('rs.*', 'u.name as grantee_name', 'u.email as grantee_email');
    const invites = await db('share_invites')
      .where({ resource_type: resourceType, resource_id: resourceId })
      .whereNull('revoked_at')
      .whereNull('accepted_at')
      .orderBy('created_at', 'desc');
    return {
      collaborators: grants.map(grantDto),
      invites: invites.map(inviteDto),
    };
  },

  async revokeCollaborator(userId, grantId) {
    const grant = await db('resource_shares').where({ id: grantId, owner_id: userId }).first();
    if (!grant) throw new AppError('Collaborator not found', 404, 'SHARE_COLLABORATOR_NOT_FOUND');
    if (!grant.revoked_at) {
      await db('resource_shares').where({ id: grantId }).update({ revoked_at: new Date() });
      await auditService.log({
        actorId: userId,
        action: 'share.collaborator_revoked',
        targetType: grant.resource_type,
        targetId: grant.resource_id,
        metadata: { grantId, granteeId: grant.grantee_user_id },
      });
    }
    return { id: grantId, revoked: true };
  },

  async revokeInvite(userId, inviteId) {
    const invite = await db('share_invites').where({ id: inviteId, owner_id: userId }).first();
    if (!invite) throw new AppError('Invite not found', 404, 'SHARE_INVITE_NOT_FOUND');
    await db('share_invites').where({ id: inviteId }).update({ revoked_at: new Date() });
    return { id: inviteId, revoked: true };
  },

  async acceptInvite(userId, rawToken) {
    const tokenHash = hashToken(rawToken || '');
    const invite = await db('share_invites').where({ token_hash: tokenHash }).first();
    if (!invite || invite.revoked_at || invite.accepted_at) {
      throw new AppError('This invitation is invalid or has already been used', 404, 'SHARE_INVITE_INVALID');
    }
    if (invite.expires_at && new Date(invite.expires_at).getTime() <= Date.now()) {
      throw new AppError('This invitation has expired', 410, 'SHARE_INVITE_EXPIRED');
    }
    const user = await db('users').where({ id: userId }).first();
    if (!user || String(user.email).toLowerCase() !== String(invite.email).toLowerCase()) {
      throw new AppError('Sign in with the invited email address to accept this invitation', 403, 'SHARE_INVITE_EMAIL_MISMATCH');
    }
    const existing = await db('resource_shares').where({
      resource_type: invite.resource_type,
      resource_id: invite.resource_id,
      grantee_user_id: userId,
    }).first();
    if (existing) {
      await db('resource_shares').where({ id: existing.id }).update({ role: invite.role, revoked_at: null, owner_id: invite.owner_id, updated_at: new Date() });
    } else {
      await db('resource_shares').insert({
        owner_id: invite.owner_id,
        resource_type: invite.resource_type,
        resource_id: invite.resource_id,
        grantee_user_id: userId,
        role: invite.role,
      });
    }
    if (invite.resource_type === 'workspace') {
      const existingMember = await db('workspace_members')
        .where({ workspace_id: invite.resource_id, user_id: userId })
        .first();
      if (!existingMember) {
        await db('workspace_members').insert({
          workspace_id: invite.resource_id,
          user_id: userId,
          role: invite.role,
        });
      }
    }
    await db('share_invites').where({ id: invite.id }).update({ accepted_at: new Date() });
    await auditService.log({
      actorId: userId,
      action: 'share.invite_accepted',
      targetType: invite.resource_type,
      targetId: invite.resource_id,
      metadata: { inviteId: invite.id, role: invite.role },
    });
    return { resourceType: invite.resource_type, resourceId: invite.resource_id, role: invite.role };
  },

  async listSharedWithMe(userId) {
    const rows = await db('resource_shares')
      .where({ grantee_user_id: userId })
      .whereNull('revoked_at')
      .orderBy('created_at', 'desc');
    const items = [];
    for (const row of rows) {
      try {
        const resource = await loadSharedResource(row.resource_type, row.resource_id);
        const owner = await db('users').where({ id: row.owner_id }).select('id', 'name').first();
        items.push({
          resourceType: row.resource_type,
          resourceId: row.resource_id,
          role: row.role,
          title: resource.title || resource.name,
          owner: owner || null,
          updatedAt: resource.updatedAt || row.created_at,
        });
      } catch {
        // Resource was deleted; omit stale grant.
      }
    }
    return { items };
  },

  async listActivity(userId, input) {
    const resourceType = normalizeType(input.resourceType);
    const resourceId = Number(input.resourceId);
    await assertResourceOwner(userId, resourceType, resourceId);
    const rows = await db('audit_logs as a')
      .leftJoin('users as u', 'u.id', 'a.actor_id')
      .where({ 'a.target_type': resourceType, 'a.target_id': resourceId })
      .where('a.action', 'like', 'share.%')
      .orderBy('a.created_at', 'desc')
      .limit(100)
      .select('a.id', 'a.action', 'a.created_at', 'a.metadata', 'u.name as actor_name');
    return {
      activity: rows.map((row) => ({
        id: row.id,
        action: row.action,
        actor: row.actor_name || 'System',
        metadata: typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata,
        createdAt: row.created_at,
      })),
    };
  },

  async exportShared(userId, input) {
    const resourceType = normalizeType(input.resourceType);
    const resourceId = Number(input.resourceId);
    const access = await assertResourceAccess(userId, resourceType, resourceId, 'viewer');
    const resource = await loadSharedResource(resourceType, resourceId);
    await auditService.log({
      actorId: userId,
      action: 'share.exported',
      targetType: resourceType,
      targetId: resourceId,
      metadata: { role: access.role },
    });
    return {
      exportedAt: new Date().toISOString(),
      exportedBy: userId,
      role: access.role,
      resource,
    };
  },

  async getPublicShare(token, { password } = {}) {
    const tokenHash = hashToken(token || '');
    const share = await db('share_links').where({ token_hash: tokenHash }).first();
    if (!share) return legacyShareService.getPublicShare(token);
    if (share.revoked_at) throw new AppError('Share link not found or no longer active', 404, 'SHARE_NOT_FOUND');
    if (share.expires_at && new Date(share.expires_at).getTime() <= Date.now()) {
      throw new AppError('This share link has expired', 410, 'SHARE_LINK_EXPIRED');
    }
    const requiresPassword = Boolean(share.password_hash);
    if (requiresPassword) {
      if (!password) {
        throw new AppError('This share link is password protected', 401, 'SHARE_PASSWORD_REQUIRED', true, { requiresPassword: true });
      }
      const ok = await bcrypt.compare(String(password), share.password_hash);
      if (!ok) throw new AppError('Incorrect share password', 403, 'SHARE_PASSWORD_INVALID', true, { requiresPassword: true });
    }
    const resource = await loadSharedResource(share.resource_type, share.resource_id);
    await db('share_links').where({ id: share.id }).update({ access_count: db.raw('access_count + 1'), last_accessed_at: new Date() });
    const payload = {
      share: {
        token,
        resourceType: share.resource_type,
        resourceName: resource.title || resource.name,
        role: share.role,
        views: (share.access_count ?? 0) + 1,
        requiresPassword,
        expiresAt: share.expires_at,
        createdAt: share.created_at,
      },
      resource,
    };
    if (resource.type === 'note') {
      payload.note = {
        id: resource.id,
        title: resource.title,
        content: resource.content,
        updatedAt: resource.updatedAt,
        author: resource.author,
      };
    }
    return payload;
  },
};

export default sharingService;
