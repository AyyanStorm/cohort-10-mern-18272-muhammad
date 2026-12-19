import { db } from '../config/db.js';
import { ensurePreferencesForUser } from '../repositories/notificationPreferenceRepository.js';
import reminderRepository from '../repositories/reminderRepository.js';
import { AppError } from '../utils/AppError.js';
import { isValidTimeZone, localDateString } from '../utils/time.js';

export const REMINDER_CHANNELS = ['in_app', 'browser', 'email'];
export const REPEAT_RULES = ['none', 'daily', 'weekly', 'monthly', 'weekdays'];

function parseRemindAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError('Reminder time is invalid', 400, 'INVALID_REMINDER_TIME');
  }
  return date;
}

function normalizeTimezone(value, fallback = 'UTC') {
  const timezone = value || fallback || 'UTC';
  if (!isValidTimeZone(timezone)) {
    throw new AppError('Choose a valid IANA timezone', 400, 'INVALID_TIMEZONE');
  }
  return timezone;
}

function normalizeChannels(channels) {
  if (channels === undefined) return undefined;
  const list = (Array.isArray(channels) ? channels : []).filter((channel) =>
    REMINDER_CHANNELS.includes(channel),
  );
  const unique = [...new Set(list)];
  if (unique.length === 0) {
    throw new AppError('Choose at least one reminder channel', 400, 'INVALID_CHANNELS');
  }
  return unique;
}

function normalizeRepeatUntil(repeatRule, repeatUntil, remindAt, timezone) {
  if (repeatRule === 'none' || !repeatUntil) return null;
  const dateString = String(repeatUntil).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateString)) {
    throw new AppError('Repeat until must be a date', 400, 'INVALID_REPEAT_UNTIL');
  }
  if (dateString < localDateString(remindAt, timezone)) {
    throw new AppError(
      'Repeat until cannot be before the reminder date',
      400,
      'INVALID_REPEAT_RANGE',
    );
  }
  return dateString;
}

async function resolveTargets(userId, payload, database = db) {
  const resolved = {};

  if (payload.task_id !== undefined) {
    if (payload.task_id === null) {
      resolved.taskId = null;
    } else {
      const task = await database('tasks')
        .where({ id: payload.task_id, user_id: userId })
        .whereNull('deleted_at')
        .select('id')
        .first();
      if (!task) throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
      resolved.taskId = task.id;
    }
  }

  if (payload.note_id !== undefined) {
    if (payload.note_id === null) {
      resolved.noteId = null;
    } else {
      const note = await database('notes')
        .where({ id: payload.note_id, user_id: userId })
        .whereNull('deleted_at')
        .select('id')
        .first();
      if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
      resolved.noteId = note.id;
    }
  }

  return resolved;
}

function ensureReminder(reminder) {
  if (!reminder) throw new AppError('Reminder not found', 404, 'REMINDER_NOT_FOUND');
  return reminder;
}

async function list(userId, query = {}) {
  const reminderList = await reminderRepository.listForUser(userId, {
    status: query.status || 'active',
    taskId: query.taskId || null,
  });
  return { reminders: reminderList };
}

async function get(userId, id) {
  return ensureReminder(await reminderRepository.findByIdForUser(id, userId));
}

async function create(userId, payload) {
  const prefs = await ensurePreferencesForUser(userId);
  const remindAt = parseRemindAt(payload.remind_at);
  const timezone = normalizeTimezone(payload.timezone, prefs.timezone);
  const repeatRule = payload.repeat_rule || 'none';
  if (!REPEAT_RULES.includes(repeatRule)) {
    throw new AppError('Invalid repeat rule', 400, 'INVALID_REPEAT_RULE');
  }
  const repeatUntil = normalizeRepeatUntil(
    repeatRule,
    payload.repeat_until,
    remindAt,
    timezone,
  );
  const channels = normalizeChannels(payload.channels) || ['in_app'];
  const targets = await resolveTargets(userId, payload);

  const id = await reminderRepository.create({
    userId,
    taskId: targets.taskId ?? null,
    noteId: targets.noteId ?? null,
    title: String(payload.title ?? '').trim(),
    message: payload.message ? String(payload.message).trim() : null,
    remindAt,
    timezone,
    repeatRule,
    repeatUntil,
    channels,
    active: payload.is_active ?? true,
  });

  return get(userId, id);
}

async function update(userId, id, payload) {
  const existing = ensureReminder(await reminderRepository.findByIdForUser(id, userId));

  const patch = {};
  if (payload.title !== undefined) patch.title = String(payload.title).trim();
  if (payload.message !== undefined) patch.message = payload.message ? String(payload.message).trim() : null;
  if (payload.channels !== undefined) {
    const channels = normalizeChannels(payload.channels);
    if (!channels) throw new AppError('Choose at least one reminder channel', 400, 'INVALID_CHANNELS');
    patch.channels = channels;
  }
  if (payload.is_active !== undefined) patch.active = Boolean(payload.is_active);

  const timezone =
    payload.timezone !== undefined ? normalizeTimezone(payload.timezone) : existing.timezone;
  if (payload.timezone !== undefined) patch.timezone = timezone;

  const remindAt =
    payload.remind_at !== undefined ? parseRemindAt(payload.remind_at) : new Date(existing.remindAt);
  if (payload.remind_at !== undefined) patch.remindAt = remindAt;

  const repeatRule = payload.repeat_rule !== undefined ? payload.repeat_rule : existing.repeatRule;
  if (!REPEAT_RULES.includes(repeatRule)) {
    throw new AppError('Invalid repeat rule', 400, 'INVALID_REPEAT_RULE');
  }
  if (payload.repeat_rule !== undefined) patch.repeatRule = repeatRule;

  const repeatUntilInput =
    payload.repeat_until !== undefined ? payload.repeat_until : existing.repeatUntil;
  const repeatUntil = normalizeRepeatUntil(repeatRule, repeatUntilInput, remindAt, timezone);
  if (payload.repeat_until !== undefined || payload.repeat_rule !== undefined) {
    patch.repeatUntil = repeatUntil;
  }

  if (payload.task_id !== undefined || payload.note_id !== undefined) {
    const targets = await resolveTargets(userId, payload);
    Object.assign(patch, targets);
  }

  const updated = await reminderRepository.update(id, userId, patch);
  return ensureReminder(updated);
}

async function remove(userId, id) {
  const existing = await reminderRepository.findByIdForUser(id, userId);
  if (!existing) throw new AppError('Reminder not found', 404, 'REMINDER_NOT_FOUND');
  await reminderRepository.remove(id, userId);
  return { id };
}

export const reminderService = {
  list,
  get,
  create,
  update,
  remove,
};

export default reminderService;
