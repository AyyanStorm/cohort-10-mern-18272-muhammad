import crypto from 'node:crypto';

import { db } from '../config/db.js';
import env from '../config/env.js';
import workspaceRepository from '../repositories/workspaceRepository.js';
import { AppError } from '../utils/AppError.js';
import auditService from './auditService.js';

export const WORKSPACE_MEMBER_ROLES = ['viewer', 'editor', 'admin'];
const MANAGE_ROLES = new Set(['owner', 'admin']);
const ROLE_RANK = { viewer: 1, editor: 2, admin: 3, owner: 4 };

function parseId(value, label = 'workspace') {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new AppError(`Invalid ${label} id`, 400, 'INVALID_ID');
  return id;
}

function inviteUrl(token) {
  return `${env.clientUrl}/invite/${token}`;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

async function requireWorkspace(actorId, workspaceId) {
  const id = parseId(workspaceId);
  const workspace = await workspaceRepository.findForUser(id, actorId);
  if (!workspace) throw new AppError('Workspace not found', 404, 'WORKSPACE_NOT_FOUND');
  return workspace;
}

async function requireManager(actorId, workspaceId) {
  const workspace = await requireWorkspace(actorId, workspaceId);
  if (!MANAGE_ROLES.has(workspace.role)) {
    throw new AppError('Only workspace owners and admins can manage members', 403, 'WORKSPACE_FORBIDDEN');
  }
  return workspace;
}

async function logActivity(workspaceId, actorId, action, detail = null) {
  await db('workspace_activities').insert({
    workspace_id: Number(workspaceId),
    actor_id: actorId,
    action,
    detail: detail ? JSON.stringify(detail) : null,
  });
}

async function syncWorkspaceGrant(workspace, userId, role, grantorId) {
  const existing = await db('resource_shares')
    .where({ resource_type: 'workspace', resource_id: workspace.id, grantee_user_id: userId })
    .first();
  if (existing) {
    await db('resource_shares')
      .where({ id: existing.id })
      .update({ role, owner_id: grantorId, revoked_at: null, updated_at: new Date() });
  } else {
    await db('resource_shares').insert({
      resource_type: 'workspace',
      resource_id: workspace.id,
      owner_id: grantorId,
      grantee_user_id: userId,
      role,
    });
  }
}

async function revokeWorkspaceGrant(workspaceId, userId) {
  await db('resource_shares')
    .where({ resource_type: 'workspace', resource_id: workspaceId, grantee_user_id: userId })
    .whereNull('revoked_at')
    .update({ revoked_at: new Date(), updated_at: new Date() });
}

function memberDto(row) {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    userId: row.user_id,
    name: row.name || 'MemoSpace user',
    email: row.email || null,
    role: row.role,
    joinedAt: row.created_at,
  };
}

function inviteDto(row) {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
  };
}

function parseDetail(value) {
  if (!value) return null;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function activityDto(row) {
  return {
    id: row.id,
    action: row.action,
    detail: parseDetail(row.detail),
    createdAt: row.created_at,
    actor: row.actor_id ? { id: row.actor_id, name: row.actor_name || 'MemoSpace user' } : null,
  };
}

export const workspaceTeamService = {
  async listMembers(actorId, rawId) {
    const workspace = await requireWorkspace(actorId, rawId);
    const rows = await db('workspace_members as m')
      .join('users as u', 'u.id', 'm.user_id')
      .where('m.workspace_id', workspace.id)
      .orderBy('m.created_at', 'asc')
      .select('m.*', 'u.name', 'u.email');
    const invites = await db('share_invites')
      .where({ resource_type: 'workspace', resource_id: workspace.id })
      .whereNull('accepted_at')
      .whereNull('revoked_at')
      .where('expires_at', '>', new Date())
      .orderBy('created_at', 'desc');
    return { members: rows.map(memberDto), invites: invites.map(inviteDto), role: workspace.role };
  },

  async addMember(actorId, rawId, { email, role = 'viewer' }) {
    const workspace = await requireManager(actorId, rawId);
    if (!WORKSPACE_MEMBER_ROLES.includes(role)) {
      throw new AppError('Invalid member role', 400, 'INVALID_WORKSPACE_ROLE');
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail) throw new AppError('Email is required', 400, 'EMAIL_REQUIRED');

    const target = await db('users').whereRaw('LOWER(email) = ?', [cleanEmail]).first();
    if (target) {
      if (Number(target.id) === Number(actorId)) {
        throw new AppError('You are already a member of this workspace', 400, 'WORKSPACE_SELF_MEMBER');
      }
      const existing = await db('workspace_members').where({ workspace_id: workspace.id, user_id: target.id }).first();
      if (existing) throw new AppError('That user is already a workspace member', 409, 'WORKSPACE_MEMBER_EXISTS');
      const [memberId] = await db('workspace_members').insert({
        workspace_id: workspace.id,
        user_id: target.id,
        role,
      });
      await syncWorkspaceGrant(workspace, target.id, role, workspace.ownerId);
      await logActivity(workspace.id, actorId, 'member.added', { userId: target.id, email: cleanEmail, role });
      await auditService.log({ actorId, action: 'workspace.member_added', targetType: 'workspace', targetId: workspace.id, metadata: { userId: target.id, role } }).catch(() => null);
      const row = await db('workspace_members as m')
        .join('users as u', 'u.id', 'm.user_id')
        .where('m.id', memberId)
        .select('m.*', 'u.name', 'u.email')
        .first();
      return { type: 'member', member: memberDto(row) };
    }

    const pending = await db('share_invites')
      .where({ resource_type: 'workspace', resource_id: workspace.id, email: cleanEmail })
      .whereNull('accepted_at')
      .whereNull('revoked_at')
      .where('expires_at', '>', new Date())
      .first();
    let token;
    let inviteId;
    if (pending) {
      inviteId = pending.id;
      // The raw token is never stored, so a fresh one is issued for re-sends.
      token = crypto.randomBytes(32).toString('hex');
      await db('share_invites').where({ id: pending.id }).update({
        role,
        token_hash: sha256(token),
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
    } else {
      token = crypto.randomBytes(32).toString('hex');
      const [id] = await db('share_invites').insert({
        token_hash: sha256(token),
        resource_type: 'workspace',
        resource_id: workspace.id,
        owner_id: workspace.ownerId,
        email: cleanEmail,
        role,
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });
      inviteId = id;
    }
    await logActivity(workspace.id, actorId, 'invite.sent', { email: cleanEmail, role });
    return {
      type: 'invite',
      invite: { id: inviteId, email: cleanEmail, role, token, url: inviteUrl(token), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) },
    };
  },

  async updateMemberRole(actorId, rawId, memberId, { role }) {
    const workspace = await requireManager(actorId, rawId);
    if (!WORKSPACE_MEMBER_ROLES.includes(role)) {
      throw new AppError('Invalid member role', 400, 'INVALID_WORKSPACE_ROLE');
    }
    const member = await db('workspace_members').where({ id: parseId(memberId, 'member'), workspace_id: workspace.id }).first();
    if (!member) throw new AppError('Workspace member not found', 404, 'WORKSPACE_MEMBER_NOT_FOUND');
    if (member.role === 'owner') throw new AppError('The workspace owner role cannot be changed', 403, 'WORKSPACE_OWNER_IMMUTABLE');
    if (Number(member.user_id) === Number(actorId) && workspace.role !== 'owner' && ROLE_RANK[role] < ROLE_RANK[workspace.role]) {
      throw new AppError('You cannot lower your own admin role', 400, 'WORKSPACE_SELF_DEMOTE');
    }
    await db('workspace_members').where({ id: member.id }).update({ role, updated_at: new Date() });
    await syncWorkspaceGrant(workspace, member.user_id, role, workspace.ownerId);
    await logActivity(workspace.id, actorId, 'member.role_updated', { userId: member.user_id, role });
    const row = await db('workspace_members as m')
      .join('users as u', 'u.id', 'm.user_id')
      .where('m.id', member.id)
      .select('m.*', 'u.name', 'u.email')
      .first();
    return { member: memberDto(row) };
  },

  async removeMember(actorId, rawId, memberId) {
    const workspace = await requireManager(actorId, rawId);
    const member = await db('workspace_members').where({ id: parseId(memberId, 'member'), workspace_id: workspace.id }).first();
    if (!member) throw new AppError('Workspace member not found', 404, 'WORKSPACE_MEMBER_NOT_FOUND');
    if (member.role === 'owner') throw new AppError('The workspace owner cannot be removed', 403, 'WORKSPACE_OWNER_IMMUTABLE');
    await db('workspace_members').where({ id: member.id }).del();
    await revokeWorkspaceGrant(workspace.id, member.user_id);
    await logActivity(workspace.id, actorId, 'member.removed', { userId: member.user_id });
    await auditService.log({ actorId, action: 'workspace.member_removed', targetType: 'workspace', targetId: workspace.id, metadata: { userId: member.user_id } }).catch(() => null);
    return { id: member.id, removed: true };
  },

  async revokeInvite(actorId, rawId, inviteId) {
    const workspace = await requireManager(actorId, rawId);
    const invite = await db('share_invites').where({ id: parseId(inviteId, 'invite'), resource_type: 'workspace', resource_id: workspace.id }).first();
    if (!invite) throw new AppError('Invite not found', 404, 'WORKSPACE_INVITE_NOT_FOUND');
    await db('share_invites').where({ id: invite.id }).update({ revoked_at: new Date() });
    await logActivity(workspace.id, actorId, 'invite.revoked', { email: invite.email });
    return { id: invite.id, revoked: true };
  },

  async listActivity(actorId, rawId, limit = 30) {
    const workspace = await requireWorkspace(actorId, rawId);
    const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const rows = await db('workspace_activities as a')
      .leftJoin('users as u', 'u.id', 'a.actor_id')
      .where('a.workspace_id', workspace.id)
      .orderBy('a.created_at', 'desc')
      .limit(safeLimit)
      .select('a.*', 'u.name as actor_name');
    return { activities: rows.map(activityDto) };
  },

  async overview(actorId, rawId) {
    const workspace = await requireWorkspace(actorId, rawId);
    const memberData = await this.listMembers(actorId, rawId);
    const notes = await db('notes as n')
      .join('users as u', 'u.id', 'n.user_id')
      .leftJoin('folders as f', 'f.id', 'n.folder_id')
      .where('n.workspace_id', workspace.id)
      .whereNull('n.deleted_at')
      .orderBy('n.updated_at', 'desc')
      .limit(100)
      .select('n.id', 'n.title', 'n.updated_at', 'n.user_id', 'n.folder_id', 'u.name as author_name', 'f.name as folder_name');
    const folders = await db('folders')
      .where({ workspace_id: workspace.id })
      .orderBy('name', 'asc')
      .select('id', 'name', 'user_id', 'parent_id');
    const projects = await db('projects')
      .where({ workspace_id: workspace.id })
      .orderBy('updated_at', 'desc')
      .select('id', 'name', 'status', 'user_id', 'updated_at');
    const activity = await this.listActivity(actorId, rawId, 15);
    return {
      workspace,
      role: workspace.role,
      members: memberData.members,
      invites: memberData.invites,
      notes: notes.map((n) => ({ id: n.id, title: n.title, author: n.author_name || 'MemoSpace user', authorId: n.user_id, folder: n.folder_name || null, updatedAt: n.updated_at })),
      folders: folders.map((f) => ({ id: f.id, name: f.name, ownerId: f.user_id, parentId: f.parent_id })),
      projects: projects.map((p) => ({ id: p.id, name: p.name, status: p.status, ownerId: p.user_id, updatedAt: p.updated_at })),
      activity: activity.activities,
    };
  },
};

export default workspaceTeamService;
