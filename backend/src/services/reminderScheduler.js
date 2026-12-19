import { db } from '../config/db.js';
import env from '../config/env.js';
import { logger } from '../config/logger.js';
import { toPreferenceDto } from '../repositories/notificationPreferenceRepository.js';
import { notificationExistsForDedupe } from '../repositories/notificationRepository.js';
import reminderRepository from '../repositories/reminderRepository.js';
import { emitToUser } from '../sockets/emitter.js';
import {
  addDaysToDateString,
  computeNextOccurrence,
  isoWeekKey,
  localDateString,
  localTimeString,
} from '../utils/time.js';
import { dispatchNotification } from './notificationDispatcher.js';

const SWEEP_BATCH_SIZE = 100;

function taskDueDate(task) {
  return task.due_date ? String(task.due_date).slice(0, 10) : null;
}

async function emitCreated(items) {
  for (const item of items) {
    emitToUser(item.userId, 'notification:new', { notification: item.notification });
  }
}

async function processDueReminders({ now, database, created }) {
  let processed = 0;

  await database.transaction(async (trx) => {
    const due = await reminderRepository.lockDue(now, SWEEP_BATCH_SIZE, trx);
    for (const row of due) {
      processed += 1;

      if (row.task_id) {
        const task = await trx('tasks')
          .where({ id: row.task_id, user_id: row.user_id })
          .select('id', 'status', 'deleted_at')
          .first();
        if (!task || task.status === 'completed' || task.deleted_at) {
          await trx('reminders')
            .where({ id: row.id })
            .update({ is_active: false, updated_at: trx.fn.now() });
          continue;
        }
      }

      const result = await dispatchNotification({
        userId: row.user_id,
        type: 'reminder',
        title: row.title,
        body: row.message ?? '',
        metadata: {
          reminderId: row.id,
          taskId: row.task_id,
          noteId: row.note_id,
          repeatRule: row.repeat_rule,
        },
        reminderId: row.id,
        taskId: row.task_id,
        noteId: row.note_id,
        channels: reminderRepository.parseChannels(row.channels),
        now,
        database: trx,
      });

      const next = computeNextOccurrence(
        row.remind_at,
        row.timezone,
        row.repeat_rule,
        row.repeat_until,
      );
      const update = { last_fired_at: now, updated_at: trx.fn.now() };
      if (next) update.remind_at = next;
      else update.is_active = false;
      await trx('reminders').where({ id: row.id }).update(update);

      if (result) {
        created.push({ userId: row.user_id, notification: result.notification });
      }
    }
  });

  return processed;
}

async function summaryCounts(database, userId, today, timezone) {
  const weekEnd = addDaysToDateString(today, 7);
  const tasks = await database('tasks')
    .where({ user_id: userId })
    .whereNull('deleted_at')
    .whereNull('archived_at')
    .whereNot('status', 'completed')
    .select('id', 'due_date');
  let dueToday = 0;
  let overdue = 0;
  let upcoming = 0;
  for (const task of tasks) {
    const due = taskDueDate(task);
    if (!due) continue;
    if (due === today) dueToday += 1;
    else if (due < today) overdue += 1;
    else if (due <= weekEnd) upcoming += 1;
  }
  return {
    active: tasks.length,
    dueToday,
    overdue,
    upcoming,
    timezone,
  };
}

async function processTaskNotifications({ now, database, created }) {
  const preferenceRows = await database('notification_preferences')
    .where((builder) => {
      builder
        .where('task_due_reminders_enabled', true)
        .orWhere('daily_summary_enabled', true)
        .orWhere('weekly_summary_enabled', true);
    })
    .select('*');

  const preferences = preferenceRows.map(toPreferenceDto);

  await database.transaction(async (trx) => {
    for (const pref of preferences) {
      if (!pref) continue;
      const nowForUser = now;
      const today = localDateString(nowForUser, pref.timezone);
      const tomorrow = addDaysToDateString(today, 1);
      const localTime = localTimeString(nowForUser, pref.timezone);

      if (pref.taskDueRemindersEnabled) {
        const tasks = await trx('tasks')
          .where({ user_id: pref.userId })
          .whereNull('deleted_at')
          .whereNull('archived_at')
          .whereNot('status', 'completed')
          .whereNotNull('due_date')
          .select('id', 'title', 'due_date');

        for (const task of tasks) {
          const due = taskDueDate(task);
          if (!due) continue;
          let result = null;

          if (due === today) {
            result = await dispatchNotification({
              userId: pref.userId,
              type: 'task_due',
              title: `Task due today: ${task.title}`,
              body: 'This task is due today.',
              metadata: { taskId: task.id, dueDate: due },
              taskId: task.id,
              dedupeKey: `task_due:${task.id}:${today}`,
              now,
              database: trx,
              preferences: pref,
            });
          } else if (due === tomorrow) {
            result = await dispatchNotification({
              userId: pref.userId,
              type: 'task_upcoming',
              title: `Task due tomorrow: ${task.title}`,
              body: `This task is due on ${due}.`,
              metadata: { taskId: task.id, dueDate: due },
              taskId: task.id,
              dedupeKey: `task_upcoming:${task.id}:${tomorrow}`,
              now,
              database: trx,
              preferences: pref,
            });
          } else if (due < today) {
            result = await dispatchNotification({
              userId: pref.userId,
              type: 'task_overdue',
              title: `Overdue task: ${task.title}`,
              body: `This task was due on ${due}.`,
              metadata: { taskId: task.id, dueDate: due },
              taskId: task.id,
              dedupeKey: `task_overdue:${task.id}:${today}`,
              now,
              database: trx,
              preferences: pref,
            });
          }

          if (result) {
            created.push({ userId: pref.userId, notification: result.notification });
          }
        }
      }

      if (pref.dailySummaryEnabled && localTime >= pref.summaryTime) {
        const dedupeKey = `daily_summary:${today}`;
        const exists = await notificationExistsForDedupe(pref.userId, dedupeKey, trx);
        if (!exists) {
          const counts = await summaryCounts(trx, pref.userId, today, pref.timezone);
          const result = await dispatchNotification({
            userId: pref.userId,
            type: 'daily_summary',
            title: 'Daily task summary',
            body: `Tasks: ${counts.dueToday} due today, ${counts.overdue} overdue, ${counts.upcoming} upcoming in the next 7 days.`,
            metadata: { ...counts, date: today },
            dedupeKey,
            now,
            database: trx,
            preferences: pref,
          });
          if (result) {
            created.push({ userId: pref.userId, notification: result.notification });
          }
        }
      }

      if (pref.weeklySummaryEnabled && localTime >= pref.summaryTime) {
        const dedupeKey = `weekly_summary:${isoWeekKey(today)}`;
        const exists = await notificationExistsForDedupe(pref.userId, dedupeKey, trx);
        if (!exists) {
          const counts = await summaryCounts(trx, pref.userId, today, pref.timezone);
          const result = await dispatchNotification({
            userId: pref.userId,
            type: 'weekly_summary',
            title: 'Weekly task summary',
            body: `Active tasks: ${counts.active}; ${counts.dueToday} due today, ${counts.overdue} overdue, ${counts.upcoming} upcoming in the next 7 days.`,
            metadata: { ...counts, week: isoWeekKey(today) },
            dedupeKey,
            now,
            database: trx,
            preferences: pref,
          });
          if (result) {
            created.push({ userId: pref.userId, notification: result.notification });
          }
        }
      }
    }
  });
}

/**
 * One scheduler pass: fire due user reminders (advancing repeat rules or
 * deactivating one-offs), then generate due/overdue task notices and daily or
 * weekly summaries for opted-in users. Safe to call repeatedly; dedupe keys
 * stop task/summary repeats from duplicating.
 */
export async function runReminderSweep({ now = new Date(), database = db } = {}) {
  const created = [];
  const remindersProcessed = await processDueReminders({ now, database, created });
  await processTaskNotifications({ now, database, created });
  await emitCreated(created);
  return {
    remindersProcessed,
    notificationsCreated: created.length,
    notifications: created.map((item) => item.notification),
  };
}

let reminderTimer = null;
let reminderInFlight = null;
let reminderStopped = true;

export function startReminderWorker({
  intervalMs = env.notifications.workerIntervalMs,
  database = db,
} = {}) {
  if (reminderTimer) return stopReminderWorker;

  reminderStopped = false;
  logger.info({ intervalMs }, 'reminder worker started');

  const tick = async () => {
    if (reminderStopped) return;
    try {
      reminderInFlight = runReminderSweep({ now: new Date(), database });
      await reminderInFlight;
    } catch (error) {
      logger.error({ err: error }, 'reminder worker tick failed');
    } finally {
      reminderInFlight = null;
      if (!reminderStopped) {
        reminderTimer = setTimeout(tick, intervalMs);
        reminderTimer.unref?.();
      }
    }
  };

  reminderTimer = setTimeout(tick, 0);
  reminderTimer.unref?.();
  return stopReminderWorker;
}

export async function stopReminderWorker() {
  reminderStopped = true;
  if (reminderTimer) {
    clearTimeout(reminderTimer);
    reminderTimer = null;
  }
  if (reminderInFlight) {
    await reminderInFlight.catch(() => {});
    reminderInFlight = null;
  }
}

export default { runReminderSweep, startReminderWorker, stopReminderWorker };
