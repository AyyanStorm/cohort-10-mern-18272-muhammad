import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

function scoped(table, query) {
  scopeWorkspace(query, table);
  return query;
}

function dateRange(date, days = 1) {
  const end = new Date(`${date}T00:00:00.000Z`);
  const start = new Date(end.getTime() - (days - 1) * 86400000);
  return { start: start.toISOString(), end: new Date(end.getTime() + 86400000).toISOString() };
}

export const productivityRepository = {
  async tasksDue(userId, date) {
    const query = scoped('tasks', db('tasks')
      .select('id', 'title', 'status', 'priority', 'due_date', 'progress')
      .where({ user_id: userId })
      .whereNull('deleted_at')
      .whereNull('archived_at')
      .whereNot('status', 'completed')
      .where('due_date', '<=', date));
    const rows = await query.orderBy('due_date', 'asc').orderBy('priority', 'desc').limit(20);
    return rows.map((row) => ({ ...row, dueDate: row.due_date ? String(row.due_date).slice(0, 10) : null, due_date: undefined }));
  },

  async eventsOn(userId, date) {
    const { start, end } = dateRange(date);
    const query = scoped('events', db('events')
      .select('id', 'title', 'start_at', 'end_at', 'all_day', 'color', 'timezone')
      .where({ user_id: userId })
      .where('start_at', '<', end)
      .where('end_at', '>', start));
    const rows = await query.orderBy('start_at', 'asc').limit(50);
    return rows.map((row) => ({ id: row.id, title: row.title, startAt: row.start_at, endAt: row.end_at, allDay: Boolean(row.all_day), color: row.color, timezone: row.timezone }));
  },

  async goalsFor(userId, date) {
    const query = scoped('daily_goals', db('daily_goals').select('id', 'title', 'completed').where({ user_id: userId, goal_date: date }));
    const rows = await query.orderBy('id', 'asc');
    return rows.map((row) => ({ id: row.id, title: row.title, completed: Boolean(row.completed) }));
  },

  async listFocus(userId, from, to) {
    const query = scoped('focus_sessions', db('focus_sessions')
      .select('id', 'task_id', 'note_id', 'label', 'duration_minutes', 'started_at', 'ended_at')
      .where({ user_id: userId })
      .where('started_at', '>=', from)
      .where('started_at', '<', to));
    const rows = await query.orderBy('started_at', 'desc').limit(200);
    return rows.map((row) => ({ id: row.id, taskId: row.task_id, noteId: row.note_id, label: row.label, durationMinutes: row.duration_minutes, startedAt: row.started_at, endedAt: row.ended_at }));
  },

  async createFocus({ userId, taskId = null, noteId = null, label = '', durationMinutes, startedAt, endedAt }) {
    const [id] = await db('focus_sessions').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      task_id: taskId,
      note_id: noteId,
      label: label || null,
      duration_minutes: durationMinutes,
      started_at: startedAt,
      ended_at: endedAt ?? null,
    });
    return id;
  },

  async findFocus(userId, id) {
    const query = scoped('focus_sessions', db('focus_sessions').where({ id, user_id: userId }));
    return query.first();
  },

  async removeFocus(userId, id) {
    const query = scoped('focus_sessions', db('focus_sessions').where({ id, user_id: userId }));
    return query.del();
  },

  async listHabits(userId) {
    const query = scoped('habits', db('habits').select('id', 'name', 'color', 'archived').where({ user_id: userId, archived: false }));
    return query.orderBy('created_at', 'asc').orderBy('id', 'asc');
  },

  async findHabit(userId, id) {
    const query = scoped('habits', db('habits').where({ id, user_id: userId }));
    return query.first();
  },

  async createHabit({ userId, name, color }) {
    const [id] = await db('habits').insert({ user_id: userId, workspace_id: currentWorkspaceId(), name, color });
    return this.findHabit(userId, id);
  },

  async updateHabit(userId, id, patch) {
    const query = scoped('habits', db('habits').where({ id, user_id: userId }));
    await query.update({ ...patch, updated_at: db.fn.now() });
    return this.findHabit(userId, id);
  },

  async removeHabit(userId, id) {
    const query = scoped('habits', db('habits').where({ id, user_id: userId }));
    return query.del();
  },

  async habitLogsFor(userId, habitIds, fromDate) {
    if (!habitIds.length) return [];
    const query = scoped('habit_logs', db('habit_logs')
      .select('habit_id', 'log_date')
      .where({ user_id: userId })
      .whereIn('habit_id', habitIds)
      .where('log_date', '>=', fromDate));
    const rows = await query.orderBy('log_date', 'desc');
    return rows.map((row) => ({ habitId: row.habit_id, date: String(row.log_date).slice(0, 10) }));
  },

  async toggleHabit(userId, habitId, date) {
    const existing = await scoped('habit_logs', db('habit_logs').where({ user_id: userId, habit_id: habitId, log_date: date })).first();
    if (existing) {
      await db('habit_logs').where({ id: existing.id }).del();
      return false;
    }
    await db('habit_logs').insert({ habit_id: habitId, user_id: userId, workspace_id: currentWorkspaceId(), log_date: date });
    return true;
  },

  async journalFor(userId, date) {
    const query = scoped('journal_entries', db('journal_entries').where({ user_id: userId, entry_date: date }));
    const row = await query.first();
    if (!row) return null;
    return { id: row.id, date: String(row.entry_date).slice(0, 10), mood: row.mood, energy: row.energy, gratitude: row.gratitude ?? '', highlights: row.highlights ?? '', notes: row.notes ?? '' };
  },

  async saveJournal(userId, data) {
    const existing = await scoped('journal_entries', db('journal_entries').where({ user_id: userId, entry_date: data.date })).first();
    const payload = {
      mood: data.mood ?? null,
      energy: data.energy ?? null,
      gratitude: data.gratitude ?? '',
      highlights: data.highlights ?? '',
      notes: data.notes ?? '',
    };
    if (existing) {
      await scoped('journal_entries', db('journal_entries').where({ id: existing.id, user_id: userId })).update({ ...payload, updated_at: db.fn.now() });
    } else {
      await db('journal_entries').insert({ user_id: userId, workspace_id: currentWorkspaceId(), entry_date: data.date, ...payload });
    }
    return this.journalFor(userId, data.date);
  },

  async focusBetween(userId, fromIso, toIso) {
    const query = scoped('focus_sessions', db('focus_sessions')
      .select('duration_minutes', 'started_at')
      .where({ user_id: userId })
      .where('started_at', '>=', fromIso)
      .where('started_at', '<', toIso));
    return query;
  },

  async completedTasksBetween(userId, fromIso, toIso) {
    const query = scoped('tasks', db('tasks')
      .select('completed_at')
      .where({ user_id: userId })
      .whereNull('deleted_at')
      .where('status', 'completed')
      .whereNotNull('completed_at')
      .where('completed_at', '>=', fromIso)
      .where('completed_at', '<', toIso));
    return query;
  },

  async journalBetween(userId, fromDate, toDate) {
    const query = scoped('journal_entries', db('journal_entries')
      .select('entry_date', 'mood', 'energy')
      .where({ user_id: userId })
      .where('entry_date', '>=', fromDate)
      .where('entry_date', '<=', toDate));
    return query;
  },
};

export default productivityRepository;
