import { db } from '../config/db.js';
import eventRepository from '../repositories/eventRepository.js';
import { AppError } from '../utils/AppError.js';
import { isValidTimeZone } from '../utils/time.js';
import { EVENT_COLORS, EVENT_RECURRENCE_RULES } from '../validators/event.js';

function parseDate(value, field) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(`${field} is invalid`, 400, 'INVALID_EVENT_TIME');
  }
  return date;
}

function normalizeTimezone(value) {
  const timezone = value || 'UTC';
  if (!isValidTimeZone(timezone)) {
    throw new AppError('Choose a valid IANA timezone', 400, 'INVALID_TIMEZONE');
  }
  return timezone;
}

function normalizeColor(value) {
  if (value === undefined || value === null) return 'orange';
  if (!EVENT_COLORS.includes(value)) {
    throw new AppError('Choose a valid event color', 400, 'INVALID_EVENT_COLOR');
  }
  return value;
}

async function resolveTargets(userId, payload, database = db) {
  const resolved = {};
  if (payload.task_id !== undefined) {
    if (payload.task_id === null) resolved.taskId = null;
    else {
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
    if (payload.note_id === null) resolved.noteId = null;
    else {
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

function ensureEvent(event) {
  if (!event) throw new AppError('Event not found', 404, 'EVENT_NOT_FOUND');
  return event;
}


function normalizeRecurrenceRule(value) {
  if (value === undefined || value === null || value === '') return 'none';
  if (!EVENT_RECURRENCE_RULES.includes(value)) {
    throw new AppError('Choose a valid recurrence rule', 400, 'INVALID_RECURRENCE');
  }
  return value;
}

function normalizeRecurrenceUntil(value) {
  if (value === undefined || value === null || value === '') return null;
  const text = String(value).slice(0, 10);
  const date = new Date(`${text}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new AppError('Recurrence end date is invalid', 400, 'INVALID_RECURRENCE');
  return text;
}

function normalizeReminderMinutes(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  const minutes = Number(value);
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 10080) {
    throw new AppError('Reminder must be between 0 and 10080 minutes', 400, 'INVALID_REMINDER');
  }
  return minutes;
}

function addOccurrence(date, rule) {
  const next = new Date(date.getTime());
  if (rule === 'daily') next.setUTCDate(next.getUTCDate() + 1);
  else if (rule === 'weekly') next.setUTCDate(next.getUTCDate() + 7);
  else if (rule === 'monthly') next.setUTCMonth(next.getUTCMonth() + 1);
  return next;
}

function expandRecurring(events, from, to) {
  if (!from || !to) return events;
  const expanded = [];
  for (const event of events) {
    const rule = event.recurrenceRule && event.recurrenceRule !== 'none' ? event.recurrenceRule : null;
    if (!rule) {
      expanded.push(event);
      continue;
    }
    const baseStart = new Date(event.startAt);
    const baseEnd = new Date(event.endAt);
    const duration = baseEnd.getTime() - baseStart.getTime();
    const until = event.recurrenceUntil ? new Date(`${event.recurrenceUntil}T23:59:59Z`) : null;
    let occurrenceStart = new Date(baseStart.getTime());
    let guard = 0;
    while (occurrenceStart < to && guard < 400 && (!until || occurrenceStart <= until)) {
      guard += 1;
      const occurrenceEnd = new Date(occurrenceStart.getTime() + duration);
      if (occurrenceEnd > from) {
        const key = `${event.id}:${occurrenceStart.toISOString()}`;
        expanded.push({
          ...event,
          occurrenceId: key,
          occurrenceStartAt: occurrenceStart.toISOString(),
          occurrenceEndAt: occurrenceEnd.toISOString(),
          startAt: occurrenceStart.toISOString(),
          endAt: occurrenceEnd.toISOString(),
        });
      }
      occurrenceStart = addOccurrence(occurrenceStart, rule);
    }
  }
  return expanded.sort((a, b) => new Date(a.startAt) - new Date(b.startAt) || Number(a.id) - Number(b.id));
}

async function list(userId, query = {}) {
  const from = query.from ? parseDate(query.from, 'from') : null;
  const to = query.to ? parseDate(query.to, 'to') : null;
  if (from && to && to <= from) {
    throw new AppError('The range end must be after its start', 400, 'INVALID_EVENT_RANGE');
  }
  const rows = await eventRepository.listForUser(userId, {
    from,
    to,
    limit: Math.min(1000, Math.max(500, Number(query.limit) || 200)),
  });
  const events = expandRecurring(rows, from, to).slice(0, query.limit ?? 200);
  return { events };
}

async function upcoming(userId, query = {}) {
  const from = query.from ? parseDate(query.from, 'from') : new Date();
  return {
    events: await eventRepository.upcomingForUser(userId, {
      from,
      limit: query.limit ?? 6,
    }),
  };
}

async function get(userId, id) {
  return ensureEvent(await eventRepository.findByIdForUser(id, userId));
}

async function create(userId, payload) {
  const startAt = parseDate(payload.start_at, 'Start time');
  const endAt = parseDate(payload.end_at, 'End time');
  if (endAt <= startAt) {
    throw new AppError('The event must end after it starts', 400, 'INVALID_EVENT_RANGE');
  }
  const timezone = normalizeTimezone(payload.timezone);
  const color = normalizeColor(payload.color);
  const targets = await resolveTargets(userId, payload);
  const id = await eventRepository.create({
    userId,
    taskId: targets.taskId ?? null,
    noteId: targets.noteId ?? null,
    title: String(payload.title ?? '').trim(),
    description: payload.description ?? null,
    location: payload.location ?? null,
    startAt,
    endAt,
    allDay: Boolean(payload.all_day),
    timezone,
    color,
    recurrenceRule: normalizeRecurrenceRule(payload.recurrence_rule),
    recurrenceUntil: normalizeRecurrenceUntil(payload.recurrence_until),
    reminderMinutes: normalizeReminderMinutes(payload.reminder_minutes) ?? null,
  });
  return get(userId, id);
}

async function update(userId, id, payload) {
  const existing = ensureEvent(await eventRepository.findByIdForUser(id, userId));
  const patch = {};
  if (payload.title !== undefined) patch.title = String(payload.title).trim();
  if (payload.description !== undefined) patch.description = payload.description ?? null;
  if (payload.location !== undefined) patch.location = payload.location ?? null;
  if (payload.timezone !== undefined) patch.timezone = normalizeTimezone(payload.timezone);
  if (payload.color !== undefined) patch.color = normalizeColor(payload.color);
  if (payload.all_day !== undefined) patch.all_day = Boolean(payload.all_day);
  if (payload.recurrence_rule !== undefined) patch.recurrence_rule = normalizeRecurrenceRule(payload.recurrence_rule);
  if (payload.recurrence_until !== undefined) patch.recurrence_until = normalizeRecurrenceUntil(payload.recurrence_until);
  if (payload.reminder_minutes !== undefined) patch.reminder_minutes = normalizeReminderMinutes(payload.reminder_minutes);

  const startAt =
    payload.start_at !== undefined ? parseDate(payload.start_at, 'Start time') : new Date(existing.startAt);
  const endAt =
    payload.end_at !== undefined ? parseDate(payload.end_at, 'End time') : new Date(existing.endAt);
  if (endAt <= startAt) {
    throw new AppError('The event must end after it starts', 400, 'INVALID_EVENT_RANGE');
  }
  if (payload.start_at !== undefined) patch.start_at = startAt;
  if (payload.end_at !== undefined) patch.end_at = endAt;

  if (payload.task_id !== undefined || payload.note_id !== undefined) {
    const targets = await resolveTargets(userId, payload);
    if (targets.taskId !== undefined) patch.task_id = targets.taskId;
    if (targets.noteId !== undefined) patch.note_id = targets.noteId;
  }

  return ensureEvent(await eventRepository.update(id, userId, patch));
}

async function remove(userId, id) {
  const existing = await eventRepository.findByIdForUser(id, userId);
  if (!existing) throw new AppError('Event not found', 404, 'EVENT_NOT_FOUND');
  await eventRepository.remove(id, userId);
  return { id };
}

export const eventService = {
  list,
  upcoming,
  get,
  create,
  update,
  remove,
};

export default eventService;
