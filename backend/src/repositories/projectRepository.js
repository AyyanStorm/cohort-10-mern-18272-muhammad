import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const PROJECT_COLUMNS = [
  'projects.id',
  'projects.user_id',
  'projects.name',
  'projects.description',
  'projects.status',
  'projects.color',
  'projects.deadline',
  'projects.position',
  'projects.archived_at',
  'projects.created_at',
  'projects.updated_at',
];

const COLUMN_FIELDS = [
  'project_columns.id',
  'project_columns.project_id',
  'project_columns.name',
  'project_columns.color',
  'project_columns.position',
  'project_columns.is_done',
];

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value).replace(' ', 'T') + (String(value).includes('T') ? '' : 'Z'));
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function toDateKey(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function toColumn(row) {
  if (!row) return null;
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    color: row.color ?? null,
    position: Number(row.position ?? 0),
    isDone: Boolean(row.is_done),
  };
}

function toProject(row) {
  if (!row) return null;
  const taskCount = Number(row.task_count ?? 0);
  const completedCount = Number(row.completed_count ?? 0);
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    status: row.status,
    color: row.color ?? null,
    deadline: toDateKey(row.deadline),
    position: Number(row.position ?? 0),
    archived: Boolean(row.archived_at),
    archivedAt: toIso(row.archived_at),
    taskCount,
    completedCount,
    progress: taskCount > 0 ? Math.round((completedCount / taskCount) * 100) : 0,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function withCounts(query) {
  return query.select(
    db.raw('(SELECT COUNT(*) FROM tasks WHERE tasks.project_id = projects.id AND tasks.deleted_at IS NULL AND tasks.archived_at IS NULL) AS task_count'),
    db.raw("(SELECT COUNT(*) FROM tasks WHERE tasks.project_id = projects.id AND tasks.deleted_at IS NULL AND tasks.archived_at IS NULL AND tasks.status = 'completed') AS completed_count"),
  );
}

export const projectRepository = {
  async listForUser(userId, { archived = false } = {}) {
    const query = withCounts(db('projects').select(PROJECT_COLUMNS)).where({ 'projects.user_id': userId });
    if (archived) query.whereNotNull('projects.archived_at');
    else query.whereNull('projects.archived_at');
    scopeWorkspace(query, 'projects');
    const rows = await query.orderBy('projects.position', 'asc').orderBy('projects.created_at', 'desc');
    return rows.map(toProject);
  },

  async findByIdForUser(id, userId) {
    const query = withCounts(db('projects').select(PROJECT_COLUMNS)).where({ 'projects.id': id, 'projects.user_id': userId });
    scopeWorkspace(query, 'projects');
    const row = await query.first();
    return toProject(row);
  },

  async create({ userId, name, description = '', status = 'active', color = null, deadline = null }) {
    const maxQuery = db('projects').where({ user_id: userId }).max({ max_position: 'position' });
    scopeWorkspace(maxQuery, 'projects');
    const maxRow = await maxQuery.first();
    const [id] = await db('projects').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      description,
      status,
      color,
      deadline,
      position: Number(maxRow?.max_position ?? -1) + 1,
    });
    return this.findByIdForUser(id, userId);
  },

  async update(id, userId, patch) {
    const data = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.description !== undefined) data.description = patch.description;
    if (patch.status !== undefined) data.status = patch.status;
    if (patch.color !== undefined) data.color = patch.color;
    if (patch.deadline !== undefined) data.deadline = patch.deadline;
    if (patch.position !== undefined) data.position = patch.position;
    if (patch.archivedAt !== undefined) data.archived_at = patch.archivedAt;
    if (Object.keys(data).length === 0) return this.findByIdForUser(id, userId);
    data.updated_at = db.fn.now();
    const query = db('projects').where({ id, user_id: userId });
    scopeWorkspace(query, 'projects');
    const affected = await query.update(data);
    if (!affected) return null;
    return this.findByIdForUser(id, userId);
  },

  async remove(id, userId) {
    const query = db('projects').where({ id, user_id: userId });
    scopeWorkspace(query, 'projects');
    return query.del();
  },

  async listColumns(projectId, userId) {
    const query = db('project_columns').select(COLUMN_FIELDS).where({ project_id: projectId, user_id: userId });
    scopeWorkspace(query, 'project_columns');
    const rows = await query.orderBy('position', 'asc').orderBy('id', 'asc');
    return rows.map(toColumn);
  },

  async findColumnForUser(columnId, userId, projectId = null) {
    const query = db('project_columns').select(COLUMN_FIELDS).where({ id: columnId, user_id: userId });
    if (projectId != null) query.andWhere('project_id', projectId);
    scopeWorkspace(query, 'project_columns');
    return toColumn(await query.first());
  },

  async createColumn({ projectId, userId, name, color = null, position, isDone = false }) {
    let nextPosition = position;
    if (nextPosition == null) {
      const maxQuery = db('project_columns').where({ project_id: projectId, user_id: userId }).max({ max_position: 'position' });
      scopeWorkspace(maxQuery, 'project_columns');
      const maxRow = await maxQuery.first();
      nextPosition = Number(maxRow?.max_position ?? -1) + 1;
    }
    const [id] = await db('project_columns').insert({
      project_id: projectId,
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      color,
      position: nextPosition,
      is_done: isDone ? 1 : 0,
    });
    return this.findColumnForUser(id, userId, projectId);
  },

  async updateColumn(columnId, projectId, userId, patch) {
    const data = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.color !== undefined) data.color = patch.color;
    if (patch.position !== undefined) data.position = patch.position;
    if (patch.isDone !== undefined) data.is_done = patch.isDone ? 1 : 0;
    if (Object.keys(data).length === 0) return this.findColumnForUser(columnId, userId, projectId);
    data.updated_at = db.fn.now();
    const query = db('project_columns').where({ id: columnId, project_id: projectId, user_id: userId });
    scopeWorkspace(query, 'project_columns');
    const affected = await query.update(data);
    if (!affected) return null;
    return this.findColumnForUser(columnId, userId, projectId);
  },

  async removeColumn(columnId, projectId, userId) {
    const query = db('project_columns').where({ id: columnId, project_id: projectId, user_id: userId });
    scopeWorkspace(query, 'project_columns');
    return query.del();
  },

  async recordActivity(projectId, userId, action, detail = null) {
    await db('project_activity').insert({ project_id: projectId, user_id: userId, action, detail });
  },

  async listActivity(projectId, userId, limit = 50) {
    const query = db('project_activity')
      .select('id', 'action', 'detail', 'created_at')
      .where({ project_id: projectId, user_id: userId });
    const rows = await query.orderBy('created_at', 'desc').orderBy('id', 'desc').limit(limit);
    return rows.map((row) => ({ id: row.id, action: row.action, detail: row.detail ?? null, createdAt: toIso(row.created_at) }));
  },
};

export default projectRepository;
