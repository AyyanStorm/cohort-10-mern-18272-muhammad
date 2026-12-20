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


const VIEW_FIELDS = [
  'project_views.id',
  'project_views.project_id',
  'project_views.name',
  'project_views.type',
  'project_views.config',
  'project_views.is_default',
  'project_views.position',
  'project_views.created_at',
  'project_views.updated_at',
];

function toView(row) {
  if (!row) return null;
  let config = {};
  if (row.config) {
    try {
      config = typeof row.config === 'string' ? JSON.parse(row.config) : row.config;
    } catch {
      config = {};
    }
  }
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    type: row.type,
    config: config && typeof config === 'object' ? config : {},
    isDefault: Boolean(row.is_default),
    position: Number(row.position ?? 0),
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


  async getOverview(projectId, userId) {
    const base = () => db('tasks')
      .where({ 'tasks.project_id': projectId, 'tasks.user_id': userId })
      .whereNull('tasks.deleted_at')
      .whereNull('tasks.archived_at');
    const row = await base().select(
      db.raw('COUNT(*) AS total'),
      db.raw("SUM(status = 'completed') AS completed"),
      db.raw("SUM(status = 'in_progress') AS in_progress"),
      db.raw("SUM(status = 'pending') AS pending"),
      db.raw("SUM(due_date IS NOT NULL AND due_date < CURDATE() AND status <> 'completed') AS overdue"),
      db.raw("SUM(due_date IS NOT NULL AND due_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 7 DAY) AND status <> 'completed') AS due_soon"),
      db.raw("SUM(priority = 'high' AND status <> 'completed') AS high_priority_count"),
    ).first();
    const byColumnRows = await base()
      .join('project_columns', 'tasks.board_column_id', 'project_columns.id')
      .groupBy('project_columns.id', 'project_columns.name', 'project_columns.position')
      .orderBy('project_columns.position', 'asc')
      .select('project_columns.id AS column_id', 'project_columns.name', db.raw('COUNT(*) AS count'));
    return {
      total: Number(row?.total ?? 0),
      completed: Number(row?.completed ?? 0),
      inProgress: Number(row?.in_progress ?? 0),
      pending: Number(row?.pending ?? 0),
      overdue: Number(row?.overdue ?? 0),
      dueSoon: Number(row?.due_soon ?? 0),
      highPriority: Number(row?.high_priority_count ?? 0),
      byColumn: byColumnRows.map((item) => ({ columnId: item.column_id, name: item.name, count: Number(item.count ?? 0) })),
    };
  },

  async listViews(projectId, userId) {
    const query = db('project_views')
      .select(VIEW_FIELDS)
      .where({ project_id: projectId, user_id: userId });
    scopeWorkspace(query, 'project_views');
    const rows = await query.orderBy('position', 'asc').orderBy('id', 'asc');
    return rows.map(toView);
  },

  async findViewById(viewId, userId, projectId) {
    const query = db('project_views')
      .select(VIEW_FIELDS)
      .where({ id: viewId, user_id: userId, project_id: projectId });
    scopeWorkspace(query, 'project_views');
    return toView(await query.first());
  },

  async createView({ projectId, userId, name, type, config = {}, isDefault = false, position }) {
    let nextPosition = position;
    if (nextPosition == null) {
      const maxQuery = db('project_views').where({ project_id: projectId, user_id: userId }).max({ max_position: 'position' });
      scopeWorkspace(maxQuery, 'project_views');
      const maxRow = await maxQuery.first();
      nextPosition = Number(maxRow?.max_position ?? -1) + 1;
    }
    const [id] = await db('project_views').insert({
      project_id: projectId,
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      type,
      config: JSON.stringify(config ?? {}),
      is_default: isDefault ? 1 : 0,
      position: nextPosition,
    });
    return this.findViewById(id, userId, projectId);
  },

  async updateView(viewId, userId, projectId, patch) {
    const data = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.type !== undefined) data.type = patch.type;
    if (patch.config !== undefined) data.config = JSON.stringify(patch.config ?? {});
    if (patch.isDefault !== undefined) data.is_default = patch.isDefault ? 1 : 0;
    if (patch.position !== undefined) data.position = patch.position;
    if (Object.keys(data).length === 0) return this.findViewById(viewId, userId, projectId);
    data.updated_at = db.fn.now();
    const query = db('project_views').where({ id: viewId, user_id: userId, project_id: projectId });
    scopeWorkspace(query, 'project_views');
    const affected = await query.update(data);
    if (!affected) return null;
    return this.findViewById(viewId, userId, projectId);
  },

  async removeView(viewId, userId, projectId) {
    const query = db('project_views').where({ id: viewId, user_id: userId, project_id: projectId });
    scopeWorkspace(query, 'project_views');
    return query.del();
  },

  async clearDefaultViews(projectId, userId) {
    const query = db('project_views').where({ project_id: projectId, user_id: userId, is_default: 1 });
    scopeWorkspace(query, 'project_views');
    return query.update({ is_default: 0, updated_at: db.fn.now() });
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
