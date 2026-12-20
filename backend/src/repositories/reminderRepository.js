import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';
import { toUtcDate } from '../utils/time.js';

const REMINDER_COLUMNS = [
  'reminders.id',
  'reminders.user_id',
  'reminders.task_id',
  'reminders.note_id',
  'reminders.title',
  'reminders.message',
  'reminders.remind_at',
  'reminders.timezone',
  'reminders.repeat_rule',
  'reminders.repeat_until',
  'reminders.channels',
  'reminders.is_active',
  'reminders.last_fired_at',
  'reminders.created_at',
  'reminders.updated_at',
];

const TASK_COLUMNS = [
  'linked_task.title as linked_task_title',
  'linked_task.status as linked_task_status',
  'linked_task.due_date as linked_task_due_date',
];

function parseChannels(value) {
  if (!value) return ['in_app'];
  if (Array.isArray(value)) return value;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : ['in_app'];
  } catch {
    return ['in_app'];
  }
}

function iso(value) {
  if (!value) return null;
  const parsed = toUtcDate(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function toReminderDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    taskId: row.task_id ?? null,
    noteId: row.note_id ?? null,
    title: row.title,
    message: row.message ?? '',
    remindAt: iso(row.remind_at),
    timezone: row.timezone,
    repeatRule: row.repeat_rule,
    repeatUntil: row.repeat_until ? String(row.repeat_until).slice(0, 10) : null,
    channels: parseChannels(row.channels),
    active: Boolean(row.is_active),
    lastFiredAt: iso(row.last_fired_at),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    task: row.task_id
      ? {
          id: row.task_id,
          title: row.linked_task_title ?? null,
          status: row.linked_task_status ?? null,
          dueDate: row.linked_task_due_date ? String(row.linked_task_due_date).slice(0, 10) : null,
        }
      : null,
  };
}

function reminderQuery(database) {
  return database('reminders')
    .leftJoin('tasks as linked_task', 'linked_task.id', 'reminders.task_id')
    .select(...REMINDER_COLUMNS, ...TASK_COLUMNS);
}

export async function listRemindersForUser(
  userId,
  { status = 'active', taskId = null } = {},
  database = db,
) {
  const query = reminderQuery(database).where('reminders.user_id', userId);
  scopeWorkspace(query, 'reminders');
  if (status === 'active') query.andWhere('reminders.is_active', true);
  if (status === 'inactive') query.andWhere('reminders.is_active', false);
  if (taskId) query.andWhere('reminders.task_id', taskId);
  if (status === 'active') {
    query.orderBy('reminders.remind_at', 'asc').orderBy('reminders.id', 'asc');
  } else {
    query.orderBy('reminders.updated_at', 'desc').orderBy('reminders.id', 'desc');
  }
  const rows = await query.limit(200);
  return rows.map(toReminderDto);
}

export async function findReminderByIdForUser(id, userId, database = db) {
  const query = reminderQuery(database)
    .where('reminders.id', id)
    .andWhere('reminders.user_id', userId);
  scopeWorkspace(query, 'reminders');
  const row = await query.first();
  return toReminderDto(row);
}

export async function createReminder(data, database = db) {
  const record = {
    user_id: data.userId,
    workspace_id: currentWorkspaceId(),
    task_id: data.taskId ?? null,
    note_id: data.noteId ?? null,
    title: data.title,
    message: data.message ?? null,
    remind_at: data.remindAt,
    timezone: data.timezone,
    repeat_rule: data.repeatRule ?? 'none',
    repeat_until: data.repeatUntil ?? null,
    channels: JSON.stringify(data.channels ?? ['in_app']),
    is_active: data.active ?? true,
    last_fired_at: data.lastFiredAt ?? null,
  };
  const [id] = await database('reminders').insert(record);
  return Number(id);
}

export async function updateReminder(id, userId, patch, database = db) {
  const updates = {};
  if (patch.taskId !== undefined) updates.task_id = patch.taskId;
  if (patch.noteId !== undefined) updates.note_id = patch.noteId;
  if (patch.title !== undefined) updates.title = patch.title;
  if (patch.message !== undefined) updates.message = patch.message;
  if (patch.remindAt !== undefined) updates.remind_at = patch.remindAt;
  if (patch.timezone !== undefined) updates.timezone = patch.timezone;
  if (patch.repeatRule !== undefined) updates.repeat_rule = patch.repeatRule;
  if (patch.repeatUntil !== undefined) updates.repeat_until = patch.repeatUntil;
  if (patch.channels !== undefined) updates.channels = JSON.stringify(patch.channels);
  if (patch.active !== undefined) updates.is_active = patch.active;

  if (Object.keys(updates).length > 0) {
    const query = database('reminders').where({ id, user_id: userId });
    scopeWorkspace(query, 'reminders');
    await query.update({ ...updates, updated_at: database.fn.now() });
  }
  return findReminderByIdForUser(id, userId, database);
}

export async function removeReminder(id, userId, database = db) {
  const query = database('reminders').where({ id, user_id: userId });
  scopeWorkspace(query, 'reminders');
  return query.del();
}

export async function lockDueReminders(now, limit = 100, database = db) {
  return database('reminders')
    .where({ is_active: true })
    .andWhere('remind_at', '<=', now)
    .orderBy('remind_at', 'asc')
    .orderBy('id', 'asc')
    .limit(limit)
    .forUpdate()
    .skipLocked();
}

export async function deactivateRemindersForTask(taskId, database = db) {
  return database('reminders')
    .where({ task_id: taskId })
    .andWhere({ is_active: true })
    .update({ is_active: false, updated_at: database.fn.now() });
}

export function parseReminderChannels(value) {
  return parseChannels(value);
}

export const reminderRepository = {
  listForUser: listRemindersForUser,
  findByIdForUser: findReminderByIdForUser,
  create: createReminder,
  update: updateReminder,
  remove: removeReminder,
  lockDue: lockDueReminders,
  deactivateForTask: deactivateRemindersForTask,
  parseChannels: parseReminderChannels,
};

export default reminderRepository;
