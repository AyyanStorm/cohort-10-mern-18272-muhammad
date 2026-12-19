import { db } from '../config/db.js';

export const DEFAULT_PREFERENCES = {
  in_app_enabled: true,
  browser_enabled: false,
  email_enabled: false,
  push_enabled: false,
  quiet_hours_enabled: false,
  quiet_hours_start: '22:00',
  quiet_hours_end: '07:00',
  timezone: 'UTC',
  task_due_reminders_enabled: false,
  daily_summary_enabled: false,
  weekly_summary_enabled: false,
  summary_time: '08:00',
};

const PREFERENCE_COLUMNS = ['user_id', ...Object.keys(DEFAULT_PREFERENCES)];

export function toPreferenceDto(row) {
  if (!row) return null;
  return {
    userId: row.user_id,
    inAppEnabled: Boolean(row.in_app_enabled),
    browserEnabled: Boolean(row.browser_enabled),
    emailEnabled: Boolean(row.email_enabled),
    pushEnabled: Boolean(row.push_enabled),
    quietHoursEnabled: Boolean(row.quiet_hours_enabled),
    quietHoursStart: row.quiet_hours_start,
    quietHoursEnd: row.quiet_hours_end,
    timezone: row.timezone,
    taskDueRemindersEnabled: Boolean(row.task_due_reminders_enabled),
    dailySummaryEnabled: Boolean(row.daily_summary_enabled),
    weeklySummaryEnabled: Boolean(row.weekly_summary_enabled),
    summaryTime: row.summary_time,
  };
}

export async function ensurePreferencesForUser(userId, database = db) {
  let row = await database('notification_preferences')
    .where({ user_id: userId })
    .select(PREFERENCE_COLUMNS)
    .first();

  if (!row) {
    try {
      await database('notification_preferences').insert({
        user_id: userId,
        ...DEFAULT_PREFERENCES,
      });
    } catch (error) {
      // Two concurrent first requests can both try to create the row.
      if (error?.code !== 'ER_DUP_ENTRY') throw error;
    }
    row = await database('notification_preferences')
      .where({ user_id: userId })
      .select(PREFERENCE_COLUMNS)
      .first();
  }

  return toPreferenceDto(row);
}

export async function updatePreferencesForUser(userId, patch, database = db) {
  await ensurePreferencesForUser(userId, database);
  const updates = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key !== 'user_id' && Object.hasOwn(DEFAULT_PREFERENCES, key) && value !== undefined) {
      updates[key] = value;
    }
  }
  if (Object.keys(updates).length > 0) {
    await database('notification_preferences')
      .where({ user_id: userId })
      .update({ ...updates, updated_at: database.fn.now() });
  }
  return ensurePreferencesForUser(userId, database);
}

export const notificationPreferenceRepository = {
  ensureForUser: ensurePreferencesForUser,
  updateForUser: updatePreferencesForUser,
  toPreferenceDto,
};

export default notificationPreferenceRepository;
