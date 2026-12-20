import productivityRepository from '../repositories/productivityRepository.js';
import taskRepository from '../repositories/taskRepository.js';
import noteRepository from '../repositories/noteRepository.js';
import { AppError } from '../utils/AppError.js';

function dateKey(value) {
  if (value) return String(value).slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function isoDay(date) {
  return new Date(`${date}T00:00:00.000Z`).toISOString().slice(0, 10);
}

function addDays(date, amount) {
  return isoDay(new Date(new Date(`${date}T00:00:00.000Z`).getTime() + amount * 86400000).toISOString().slice(0, 10));
}

function computeStreak(dates, date) {
  const set = new Set(dates);
  let cursor = date;
  let streak = 0;
  while (set.has(cursor) && streak < 400) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  return streak;
}

function rangeDays(date, days) {
  const keys = [];
  for (let index = days - 1; index >= 0; index -= 1) keys.push(addDays(date, -index));
  return keys;
}

const productivityService = {
  async habitsWithStatus(userId, date) {
    const habits = await productivityRepository.listHabits(userId);
    const logs = await productivityRepository.habitLogsFor(userId, habits.map((habit) => habit.id), addDays(date, -120));
    const byHabit = new Map();
    for (const log of logs) {
      if (!byHabit.has(log.habitId)) byHabit.set(log.habitId, []);
      byHabit.get(log.habitId).push(log.date);
    }
    return habits.map((habit) => {
      const dates = byHabit.get(habit.id) ?? [];
      return {
        id: habit.id,
        name: habit.name,
        color: habit.color,
        doneToday: dates.includes(date),
        streak: computeStreak(dates, date),
      };
    });
  },

  async overview(userId, query = {}) {
    const date = dateKey(query.date);
    const [tasks, events, goals, habits, journal, sessions] = await Promise.all([
      productivityRepository.tasksDue(userId, date),
      productivityRepository.eventsOn(userId, date),
      productivityRepository.goalsFor(userId, date),
      this.habitsWithStatus(userId, date),
      productivityRepository.journalFor(userId, date),
      productivityRepository.listFocus(userId, `${date}T00:00:00.000Z`, `${addDays(date, 1)}T00:00:00.000Z`),
    ]);
    const focusMinutes = sessions.reduce((total, session) => total + Number(session.durationMinutes ?? 0), 0);
    return { overview: { date, tasks, events, goals, habits, journal, focusMinutes, focusSessions: sessions.length } };
  },

  async stats(userId, query = {}) {
    const date = dateKey(query.date);
    const days = query.days ?? 84;
    const keys = rangeDays(date, days);
    const fromIso = `${keys[0]}T00:00:00.000Z`;
    const toIso = `${addDays(date, 1)}T00:00:00.000Z`;
    const [focusRows, taskRows, journalRows] = await Promise.all([
      productivityRepository.focusBetween(userId, fromIso, toIso),
      productivityRepository.completedTasksBetween(userId, fromIso, toIso),
      productivityRepository.journalBetween(userId, keys[0], date),
    ]);
    const map = new Map(keys.map((key) => [key, { date: key, focusMinutes: 0, sessions: 0, completedTasks: 0 }]));
    for (const row of focusRows) {
      const key = new Date(row.started_at).toISOString().slice(0, 10);
      const entry = map.get(key);
      if (entry) {
        entry.focusMinutes += Number(row.duration_minutes ?? 0);
        entry.sessions += 1;
      }
    }
    for (const row of taskRows) {
      const key = new Date(row.completed_at).toISOString().slice(0, 10);
      const entry = map.get(key);
      if (entry) entry.completedTasks += 1;
    }
    const heatmap = Array.from(map.values());
    const totalFocus = heatmap.reduce((sum, day) => sum + day.focusMinutes, 0);
    const totalSessions = heatmap.reduce((sum, day) => sum + day.sessions, 0);
    const totalCompleted = heatmap.reduce((sum, day) => sum + day.completedTasks, 0);
    const moods = journalRows.map((row) => row.mood).filter((value) => Number.isFinite(Number(value)));
    return {
      stats: {
        date,
        days,
        heatmap,
        totalFocusMinutes: totalFocus,
        totalSessions,
        totalCompletedTasks: totalCompleted,
        averageMood: moods.length ? Number((moods.reduce((sum, value) => sum + Number(value), 0) / moods.length).toFixed(1)) : null,
        activeDays: heatmap.filter((day) => day.focusMinutes > 0 || day.completedTasks > 0).length,
      },
    };
  },

  async listFocus(userId, query = {}) {
    const date = dateKey(query.date);
    const from = query.from ?? `${addDays(date, -30)}T00:00:00.000Z`;
    const to = query.to ?? `${addDays(date, 1)}T00:00:00.000Z`;
    return { sessions: await productivityRepository.listFocus(userId, new Date(from), new Date(to)) };
  },

  async createFocus(userId, payload) {
    if (payload.task_id != null) {
      const task = await taskRepository.findByIdForUser(payload.task_id, userId);
      if (!task) throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
    }
    if (payload.note_id != null) {
      const note = await noteRepository.findByIdForUser(payload.note_id, userId);
      if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
    }
    const endedAt = payload.ended_at ?? new Date();
    const startedAt = payload.started_at ? new Date(payload.started_at) : new Date(new Date(endedAt).getTime() - payload.duration_minutes * 60000);
    const id = await productivityRepository.createFocus({
      userId,
      taskId: payload.task_id ?? null,
      noteId: payload.note_id ?? null,
      label: payload.label ?? '',
      durationMinutes: payload.duration_minutes,
      startedAt,
      endedAt,
    });
    return { focus: { id, durationMinutes: payload.duration_minutes, label: payload.label ?? '', startedAt, endedAt } };
  },

  async removeFocus(userId, id) {
    const existing = await productivityRepository.findFocus(userId, id);
    if (!existing) throw new AppError('Focus session not found', 404, 'FOCUS_NOT_FOUND');
    await productivityRepository.removeFocus(userId, id);
    return { id };
  },

  async listHabits(userId, query = {}) {
    const date = dateKey(query.date);
    return { habits: await this.habitsWithStatus(userId, date) };
  },

  async createHabit(userId, payload) {
    const habit = await productivityRepository.createHabit({ userId, name: payload.name.trim(), color: payload.color });
    return { habit: { id: habit.id, name: habit.name, color: habit.color, doneToday: false, streak: 0 } };
  },

  async updateHabit(userId, id, payload) {
    const existing = await productivityRepository.findHabit(userId, id);
    if (!existing) throw new AppError('Habit not found', 404, 'HABIT_NOT_FOUND');
    const habit = await productivityRepository.updateHabit(userId, id, payload);
    return { habit: { id: habit.id, name: habit.name, color: habit.color, archived: Boolean(habit.archived) } };
  },

  async removeHabit(userId, id) {
    const existing = await productivityRepository.findHabit(userId, id);
    if (!existing) throw new AppError('Habit not found', 404, 'HABIT_NOT_FOUND');
    await productivityRepository.removeHabit(userId, id);
    return { id };
  },

  async toggleHabit(userId, id, payload) {
    const existing = await productivityRepository.findHabit(userId, id);
    if (!existing) throw new AppError('Habit not found', 404, 'HABIT_NOT_FOUND');
    const done = await productivityRepository.toggleHabit(userId, id, payload.date);
    const habits = await this.habitsWithStatus(userId, payload.date);
    const habit = habits.find((item) => item.id === id) ?? { id, name: existing.name, color: existing.color, doneToday: done, streak: 0 };
    return { habit, completed: done };
  },

  async journal(userId, query = {}) {
    const date = dateKey(query.date);
    return { journal: await productivityRepository.journalFor(userId, date) };
  },

  async saveJournal(userId, payload) {
    const journal = await productivityRepository.saveJournal(userId, payload);
    return { journal };
  },
};

export default productivityService;
