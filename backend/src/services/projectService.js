import { logger } from '../config/logger.js';
import projectRepository from '../repositories/projectRepository.js';
import taskRepository from '../repositories/taskRepository.js';
import { AppError } from '../utils/AppError.js';
import { emitToUser } from '../sockets/emitter.js';

const DEFAULT_COLUMNS = [
  { name: 'To Do', position: 0, isDone: false },
  { name: 'In Progress', position: 1, isDone: false },
  { name: 'Review', position: 2, isDone: false },
  { name: 'Completed', position: 3, isDone: true },
];
const MAX_COLUMNS = 20;
const MAX_VIEWS = 20;
const VIEW_TYPES = ['list', 'table', 'timeline', 'calendar', 'gantt'];
const DEFAULT_VIEWS = [
  { name: 'Table', type: 'table', isDefault: true },
  { name: 'List', type: 'list' },
  { name: 'Timeline', type: 'timeline' },
  { name: 'Calendar', type: 'calendar' },
  { name: 'Gantt', type: 'gantt' },
];
const MAX_PROJECTS = 100;

function ensureProject(project) {
  if (!project) throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
  return project;
}

function cleanName(value) {
  const name = String(value ?? '').trim().slice(0, 120);
  if (!name) throw new AppError('Project name is required', 400, 'VALIDATION_ERROR');
  return name;
}

function cleanDate(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return value;
}

async function detail(userId, projectId) {
  const project = ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  const [columns, views, activity, overview] = await Promise.all([
    projectRepository.listColumns(projectId, userId),
    projectRepository.listViews(projectId, userId),
    projectRepository.listActivity(projectId, userId),
    projectRepository.getOverview(projectId, userId),
  ]);
  return { project, columns, views, activity, overview };
}

async function listTasks(userId, projectId, query = {}) {
  ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(500, Math.max(1, Number(query.limit) || 200));
  const { rows, total } = await taskRepository.listForUser(userId, {
    ...query,
    project_id: projectId,
    page,
    limit,
    view: query.view || 'active',
  });
  return { tasks: rows, total };
}

async function create(userId, payload) {
  const all = await projectRepository.listForUser(userId);
  const archived = await projectRepository.listForUser(userId, { archived: true });
  if (all.length + archived.length >= MAX_PROJECTS) {
    throw new AppError(`You can keep up to ${MAX_PROJECTS} projects`, 400, 'PROJECT_LIMIT');
  }
  const project = await projectRepository.create({
    userId,
    name: cleanName(payload.name),
    description: String(payload.description ?? '').trim().slice(0, 2000),
    status: payload.status ?? 'active',
    color: payload.color ?? null,
    deadline: cleanDate(payload.deadline) ?? null,
  });
  for (const column of DEFAULT_COLUMNS) {
    await projectRepository.createColumn({ projectId: project.id, userId, ...column });
  }
  for (const view of DEFAULT_VIEWS) {
    await projectRepository.createView({ projectId: project.id, userId, ...view });
  }
  await projectRepository.recordActivity(project.id, userId, 'project.created', project.name);
  logger.info({ event: 'project.created', userId, projectId: project.id }, 'project created');
  return detail(userId, project.id);
}

async function update(userId, projectId, payload) {
  ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  const patch = {};
  if (payload.name !== undefined) patch.name = cleanName(payload.name);
  if (payload.description !== undefined) patch.description = String(payload.description ?? '').trim().slice(0, 2000);
  if (payload.status !== undefined) patch.status = payload.status;
  if (payload.color !== undefined) patch.color = payload.color;
  if (payload.deadline !== undefined) patch.deadline = cleanDate(payload.deadline);
  if (payload.position !== undefined) patch.position = payload.position;
  if (Object.keys(patch).length === 0) throw new AppError('No fields to update', 400, 'NO_FIELDS');
  await projectRepository.update(projectId, userId, patch);
  await projectRepository.recordActivity(projectId, userId, 'project.updated', Object.keys(patch).join(', '));
  return detail(userId, projectId);
}

async function setArchived(userId, projectId, archived) {
  const project = ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  if (Boolean(project.archived) !== archived) {
    await projectRepository.update(projectId, userId, { archivedAt: archived ? new Date() : null });
    await projectRepository.recordActivity(projectId, userId, archived ? 'project.archived' : 'project.unarchived', project.name);
  }
  return detail(userId, projectId);
}

async function remove(userId, projectId) {
  const project = ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  await projectRepository.remove(projectId, userId);
  logger.info({ event: 'project.deleted', userId, projectId }, 'project deleted');
  return { id: project.id };
}

async function duplicate(userId, projectId) {
  const { project, columns } = await (async () => {
    const source = ensureProject(await projectRepository.findByIdForUser(projectId, userId));
    return { project: source, columns: await projectRepository.listColumns(projectId, userId) };
  })();
  const copy = await projectRepository.create({
    userId,
    name: `${project.name} (copy)`.slice(0, 120),
    description: project.description,
    status: project.status,
    color: project.color,
    deadline: project.deadline,
  });
  for (const column of columns) {
    await projectRepository.createColumn({
      projectId: copy.id,
      userId,
      name: column.name,
      color: column.color,
      position: column.position,
      isDone: column.isDone,
    });
  }
  for (const view of DEFAULT_VIEWS) {
    await projectRepository.createView({ projectId: copy.id, userId, ...view });
  }
  await projectRepository.recordActivity(copy.id, userId, 'project.duplicated', project.name);
  return detail(userId, copy.id);
}


async function createFromTemplate(userId, template) {
  const data = template.data && typeof template.data === 'object' ? template.data : {};
  const templateColumns = Array.isArray(data.columns) ? data.columns.slice(0, MAX_COLUMNS) : [];
  const project = await projectRepository.create({
    userId,
    name: (data.name || template.name || 'Untitled project').slice(0, 120),
    description: String(data.description ?? template.description ?? '').trim().slice(0, 2000),
    status: data.status ?? 'active',
    color: data.color ?? null,
    deadline: cleanDate(data.deadline) ?? null,
  });
  const columns = templateColumns.length > 0
    ? templateColumns.map((column) => ({
        name: String(column.name ?? 'Column').trim().slice(0, 80) || 'Column',
        color: column.color ?? null,
        isDone: Boolean(column.isDone),
        position: column.position,
      }))
    : DEFAULT_COLUMNS;
  for (const column of columns) {
    await projectRepository.createColumn({ projectId: project.id, userId, ...column });
  }
  for (const view of DEFAULT_VIEWS) {
    await projectRepository.createView({ projectId: project.id, userId, ...view });
  }
  await projectRepository.recordActivity(project.id, userId, 'project.created', `From template: ${template.name}`);
  return detail(userId, project.id);
}

async function createColumn(userId, projectId, payload) {
  ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  const columns = await projectRepository.listColumns(projectId, userId);
  if (columns.length >= MAX_COLUMNS) {
    throw new AppError(`A board can have up to ${MAX_COLUMNS} columns`, 400, 'COLUMN_LIMIT');
  }
  const column = await projectRepository.createColumn({
    projectId,
    userId,
    name: String(payload.name ?? '').trim().slice(0, 80) || 'Column',
    color: payload.color ?? null,
    isDone: Boolean(payload.isDone),
    position: payload.position,
  });
  await projectRepository.recordActivity(projectId, userId, 'column.created', column.name);
  return { column };
}

async function updateColumn(userId, projectId, columnId, payload) {
  ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  const existing = await projectRepository.findColumnForUser(columnId, userId, projectId);
  if (!existing) throw new AppError('Column not found', 404, 'COLUMN_NOT_FOUND');
  const patch = {};
  if (payload.name !== undefined) patch.name = String(payload.name).trim().slice(0, 80);
  if (payload.color !== undefined) patch.color = payload.color;
  if (payload.isDone !== undefined) patch.isDone = Boolean(payload.isDone);
  if (payload.position !== undefined) patch.position = payload.position;
  if (Object.keys(patch).length === 0) throw new AppError('No fields to update', 400, 'NO_FIELDS');
  const column = await projectRepository.updateColumn(columnId, projectId, userId, patch);
  return { column };
}

async function removeColumn(userId, projectId, columnId) {
  ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  const columns = await projectRepository.listColumns(projectId, userId);
  if (!columns.some((column) => column.id === columnId)) {
    throw new AppError('Column not found', 404, 'COLUMN_NOT_FOUND');
  }
  if (columns.length <= 1) {
    throw new AppError('A board needs at least one column', 400, 'LAST_COLUMN');
  }
  await projectRepository.removeColumn(columnId, projectId, userId);
  await projectRepository.recordActivity(projectId, userId, 'column.deleted', String(columnId));
  return { id: columnId };
}

async function moveTask(userId, projectId, taskId, payload) {
  ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  const task = await taskRepository.findByIdForUser(taskId, userId);
  if (!task) throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  const column = await projectRepository.findColumnForUser(payload.columnId, userId, projectId);
  if (!column) throw new AppError('Column not found', 404, 'COLUMN_NOT_FOUND');
  const patch = { project_id: projectId, board_column_id: column.id };
  if (column.isDone) {
    patch.status = 'completed';
    patch.progress = 100;
    patch.completed_at = task.completed_at ?? new Date();
  } else if (task.status === 'completed') {
    patch.status = 'in_progress';
    patch.progress = 0;
    patch.completed_at = null;
  }
  await taskRepository.updateForUser(task.id, userId, patch);
  await projectRepository.recordActivity(projectId, userId, 'task.moved', `${task.title} → ${column.name}`);
  const updated = await taskRepository.findByIdForUser(task.id, userId);
  emitToUser(userId, 'task:updated', { task: updated });
  return { task: updated, column };
}


function cleanViewPayload(payload) {
  const name = String(payload.name ?? '').trim().slice(0, 80);
  if (!name) throw new AppError('View name is required', 400, 'VALIDATION_ERROR');
  const type = payload.type ?? 'table';
  if (!VIEW_TYPES.includes(type)) throw new AppError('Unsupported view type', 400, 'VALIDATION_ERROR');
  return { name, type, config: payload.config && typeof payload.config === 'object' ? payload.config : {} };
}

async function listViews(userId, projectId) {
  ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  return { views: await projectRepository.listViews(projectId, userId) };
}

async function createView(userId, projectId, payload) {
  ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  const views = await projectRepository.listViews(projectId, userId);
  if (views.length >= MAX_VIEWS) throw new AppError(`A project can have up to ${MAX_VIEWS} views`, 400, 'VIEW_LIMIT');
  const cleaned = cleanViewPayload(payload);
  if (payload.isDefault) await projectRepository.clearDefaultViews(projectId, userId);
  const view = await projectRepository.createView({ projectId, userId, ...cleaned, isDefault: Boolean(payload.isDefault) });
  await projectRepository.recordActivity(projectId, userId, 'view.created', view.name);
  return { view };
}

async function updateView(userId, projectId, viewId, payload) {
  ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  const existing = await projectRepository.findViewById(viewId, userId, projectId);
  if (!existing) throw new AppError('View not found', 404, 'VIEW_NOT_FOUND');
  const patch = {};
  if (payload.name !== undefined || payload.type !== undefined) {
    const cleaned = cleanViewPayload({ ...existing, ...payload });
    patch.name = cleaned.name;
    patch.type = cleaned.type;
  }
  if (payload.config !== undefined) patch.config = payload.config && typeof payload.config === 'object' ? payload.config : {};
  if (payload.isDefault !== undefined) {
    patch.isDefault = Boolean(payload.isDefault);
    if (patch.isDefault) await projectRepository.clearDefaultViews(projectId, userId);
  }
  if (payload.position !== undefined) patch.position = payload.position;
  if (Object.keys(patch).length === 0) throw new AppError('No fields to update', 400, 'NO_FIELDS');
  const view = await projectRepository.updateView(viewId, userId, projectId, patch);
  await projectRepository.recordActivity(projectId, userId, 'view.updated', view.name);
  return { view };
}

async function removeView(userId, projectId, viewId) {
  ensureProject(await projectRepository.findByIdForUser(projectId, userId));
  const existing = await projectRepository.findViewById(viewId, userId, projectId);
  if (!existing) throw new AppError('View not found', 404, 'VIEW_NOT_FOUND');
  const views = await projectRepository.listViews(projectId, userId);
  if (views.length <= 1) throw new AppError('A project needs at least one saved view', 400, 'LAST_VIEW');
  await projectRepository.removeView(viewId, userId, projectId);
  await projectRepository.recordActivity(projectId, userId, 'view.deleted', existing.name);
  return { id: viewId };
}

export const projectService = {
  list: async (userId, query = {}) => ({ projects: await projectRepository.listForUser(userId, { archived: query.archived === 'true' }) }),
  get: detail,
  tasks: listTasks,
  create,
  createFromTemplate,
  update,
  archive: (userId, projectId) => setArchived(userId, projectId, true),
  unarchive: (userId, projectId) => setArchived(userId, projectId, false),
  remove,
  duplicate,
  createColumn,
  updateColumn,
  removeColumn,
  moveTask,
  listViews,
  createView,
  updateView,
  removeView,
};

export default projectService;
