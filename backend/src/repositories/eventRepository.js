import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const EVENT_COLUMNS = [
  'events.id',
  'events.user_id',
  'events.task_id',
  'events.note_id',
  'events.title',
  'events.description',
  'events.location',
  'events.start_at',
  'events.end_at',
  'events.all_day',
  'events.timezone',
  'events.color',
  'events.created_at',
  'events.updated_at',
  'linked_task.title as linked_task_title',
  'linked_note.title as linked_note_title',
];

function toIso(value) {
  if (!value) return value;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value).replace(' ', 'T') + (String(value).includes('T') ? '' : 'Z'));
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function toDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    description: row.description ?? '',
    location: row.location ?? '',
    startAt: toIso(row.start_at),
    endAt: toIso(row.end_at),
    allDay: Boolean(row.all_day),
    timezone: row.timezone,
    color: row.color,
    taskId: row.task_id ?? null,
    noteId: row.note_id ?? null,
    task: row.task_id ? { id: row.task_id, title: row.linked_task_title ?? 'Task' } : null,
    note: row.note_id ? { id: row.note_id, title: row.linked_note_title ?? 'Note' } : null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function baseQuery(database = db) {
  return database('events')
    .leftJoin('tasks as linked_task', 'linked_task.id', 'events.task_id')
    .leftJoin('notes as linked_note', 'linked_note.id', 'events.note_id')
    .select(EVENT_COLUMNS);
}

async function listForUser(userId, { from, to, limit = 200 } = {}) {
  const query = baseQuery().where('events.user_id', userId);
  scopeWorkspace(query, 'events');
  if (from) query.where('events.end_at', '>', from);
  if (to) query.where('events.start_at', '<', to);
  const rows = await query.orderBy('events.start_at', 'asc').orderBy('events.id', 'asc').limit(limit);
  return rows.map(toDto);
}

async function upcomingForUser(userId, { from, limit = 6 } = {}) {
  const query = baseQuery()
    .where('events.user_id', userId)
    .where('events.end_at', '>=', from);
  scopeWorkspace(query, 'events');
  const rows = await query
    .orderBy('events.start_at', 'asc')
    .orderBy('events.id', 'asc')
    .limit(limit);
  return rows.map(toDto);
}

async function findByIdForUser(id, userId, database = db) {
  const query = baseQuery(database).where('events.id', id).where('events.user_id', userId);
  scopeWorkspace(query, 'events');
  const row = await query.first();
  return toDto(row);
}

async function create(data, database = db) {
  const [id] = await database('events').insert({
    user_id: data.userId,
    workspace_id: currentWorkspaceId(),
    task_id: data.taskId ?? null,
    note_id: data.noteId ?? null,
    title: data.title,
    description: data.description ?? null,
    location: data.location ?? null,
    start_at: data.startAt,
    end_at: data.endAt,
    all_day: Boolean(data.allDay),
    timezone: data.timezone,
    color: data.color,
  });
  return id;
}

async function update(id, userId, patch, database = db) {
  const changes = { ...patch, updated_at: database.fn.now() };
  const query = database('events').where({ id, user_id: userId });
  scopeWorkspace(query, 'events');
  await query.update(changes);
  return findByIdForUser(id, userId, database);
}

async function remove(id, userId, database = db) {
  const query = database('events').where({ id, user_id: userId });
  scopeWorkspace(query, 'events');
  return query.del();
}

export const eventRepository = {
  listForUser,
  upcomingForUser,
  findByIdForUser,
  create,
  update,
  remove,
};

export default eventRepository;
