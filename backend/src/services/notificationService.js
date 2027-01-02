import { db } from '../config/db.js';
import env from '../config/env.js';
import { ensurePreferencesForUser, updatePreferencesForUser } from '../repositories/notificationPreferenceRepository.js';
import notificationRepository from '../repositories/notificationRepository.js';
import reminderRepository from '../repositories/reminderRepository.js';
import { AppError } from '../utils/AppError.js';

const PREFERENCE_FIELDS = {
  inAppEnabled: 'in_app_enabled',
  browserEnabled: 'browser_enabled',
  emailEnabled: 'email_enabled',
  pushEnabled: 'push_enabled',
  quietHoursEnabled: 'quiet_hours_enabled',
  quietHoursStart: 'quiet_hours_start',
  quietHoursEnd: 'quiet_hours_end',
  timezone: 'timezone',
  taskDueRemindersEnabled: 'task_due_reminders_enabled',
  dailySummaryEnabled: 'daily_summary_enabled',
  weeklySummaryEnabled: 'weekly_summary_enabled',
  summaryTime: 'summary_time',
};

function decoratePreferences(prefs) {
  return {
    ...prefs,
    capabilities: {
      emailDeliveryAvailable: Boolean(env.notifications.emailEnabled),
      emailBlockedReason: env.notifications.emailEnabled
        ? null
        : 'Email delivery activates once the sender domain is verified',
      pushAvailable: false,
      pushBlockedReason: 'Push notifications need FCM/APNs credentials and are not configured',
    },
  };
}

async function getPreferences(userId) {
  const prefs = await ensurePreferencesForUser(userId);
  return decoratePreferences(prefs);
}

async function updatePreferences(userId, payload) {
  const patch = {};
  for (const [camel, snake] of Object.entries(PREFERENCE_FIELDS)) {
    if (payload[camel] !== undefined) patch[snake] = payload[camel];
  }
  if (Object.keys(patch).length === 0) {
    throw new AppError('Choose at least one preference to update', 400, 'VALIDATION_ERROR');
  }
  const updated = await updatePreferencesForUser(userId, patch);
  return decoratePreferences(updated);
}

function ensureNotification(notification) {
  if (!notification) {
    throw new AppError('Notification not found', 404, 'NOTIFICATION_NOT_FOUND');
  }
  return notification;
}

async function listNotifications(userId, query = {}) {
  const filter = query.filter || 'all';
  const page = Number(query.page) || 1;
  const limit = Number(query.limit) || 50;
  const [{ notifications, total }, unreadCount] = await Promise.all([
    notificationRepository.listForUser(userId, { filter, page, limit }),
    notificationRepository.countUnread(userId),
  ]);
  return {
    notifications,
    total,
    unreadCount,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

async function getUnreadCount(userId) {
  return { unreadCount: await notificationRepository.countUnread(userId) };
}

async function markRead(userId, id) {
  const existing = ensureNotification(
    await notificationRepository.findByIdForUser(id, userId),
  );
  if (existing.read) {
    return {
      notification: existing,
      unreadCount: await notificationRepository.countUnread(userId),
    };
  }
  const notification = await notificationRepository.markRead(id, userId);
  return {
    notification,
    unreadCount: await notificationRepository.countUnread(userId),
  };
}

async function markAllRead(userId) {
  const updated = await notificationRepository.markAllRead(userId);
  return { updated: Number(updated) || 0, unreadCount: 0 };
}

async function snooze(userId, id, payload, { now = new Date(), database = db } = {}) {
  let snoozeAt;
  if (payload.snoozedUntil) {
    snoozeAt = new Date(payload.snoozedUntil);
    if (Number.isNaN(snoozeAt.getTime()) || snoozeAt.getTime() <= now.getTime()) {
      throw new AppError('Snooze time must be in the future', 400, 'INVALID_SNOOZE_TIME');
    }
  } else {
    const minutes = Number(payload.minutes);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 10080) {
      throw new AppError('Choose a snooze time between 1 minute and 7 days', 400, 'INVALID_SNOOZE_TIME');
    }
    snoozeAt = new Date(now.getTime() + minutes * 60_000);
  }

  const result = await database.transaction(async (trx) => {
    const existing = ensureNotification(
      await notificationRepository.findByIdForUser(id, userId, trx),
    );
    const prefs = await ensurePreferencesForUser(userId, trx);

    const notification = await notificationRepository.snooze(id, userId, snoozeAt, trx);

    let reminder;
    if (existing.reminderId) {
      const linked = await reminderRepository.findByIdForUser(existing.reminderId, userId, trx);
      if (linked) {
        reminder = await reminderRepository.update(
          linked.id,
          userId,
          { remindAt: snoozeAt, active: true },
          trx,
        );
      }
    }

    if (!reminder) {
      let taskId = existing.taskId ?? null;
      if (taskId) {
        const task = await trx('tasks')
          .where({ id: taskId, user_id: userId })
          .whereNull('deleted_at')
          .select('id')
          .first();
        if (!task) taskId = null;
      }
      let noteId = existing.noteId ?? null;
      if (noteId) {
        const note = await trx('notes')
          .where({ id: noteId, user_id: userId })
          .whereNull('deleted_at')
          .select('id')
          .first();
        if (!note) noteId = null;
      }
      const channels =
        existing.channels?.length > 0
          ? existing.channels.filter((channel) => ['in_app', 'browser', 'email'].includes(channel))
          : ['in_app'];
      const reminderId = await reminderRepository.create(
        {
          userId,
          taskId,
          noteId,
          title: existing.title,
          message: existing.body,
          remindAt: snoozeAt,
          timezone: prefs.timezone,
          repeatRule: 'none',
          repeatUntil: null,
          channels: channels.length > 0 ? channels : ['in_app'],
          active: true,
        },
        trx,
      );
      reminder = await reminderRepository.findByIdForUser(reminderId, userId, trx);
    }

    return { notification, reminder };
  });

  return {
    ...result,
    unreadCount: await notificationRepository.countUnread(userId),
  };
}

export const notificationService = {
  getPreferences,
  updatePreferences,
  listNotifications,
  getUnreadCount,
  markRead,
  markAllRead,
  snooze,
};

export default notificationService;
