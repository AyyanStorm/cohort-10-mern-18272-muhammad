import { listReminders } from '../api/reminders.js';
import { isNativeShell } from './nativePlatform.js';
import { buildReminderOccurrences, isWithinQuietHours } from './reminderSchedule.js';

export const NATIVE_NOTIFICATION_CHANNEL = 'memospace_reminders';
export const REMINDER_NOTIFICATION_KIND = 'memospace-reminder';
export const NOTIFICATION_KIND = 'memospace-notification';
export const REMINDER_ID_BASE = 100000;
export const IMMEDIATE_ID_BASE = 2000000;
export const REMINDERS_CHANGED_EVENT = 'memospace:reminders-changed';
const ASKED_KEY = 'memospace:native-notifications-asked-v1';
const MAX_TOTAL_SCHEDULED = 180;
const MAX_REMINDER_OCCURRENCES = 16;

let syncQueue = Promise.resolve();
const scheduledReminderIds = new Set();

async function loadPlugin() {
  if (!isNativeShell()) return null;
  try {
    const module = await import('@capacitor/local-notifications');
    return module.LocalNotifications || module.default || null;
  } catch {
    return null;
  }
}

async function ensureChannel(plugin) {
  try {
    await plugin.createChannel({
      id: NATIVE_NOTIFICATION_CHANNEL,
      name: 'MemoSpace reminders',
      description: 'Reminders and task alerts',
      importance: 4,
      visibility: 0,
      lights: true,
      lightColor: '#E16A3A',
      vibration: true,
    });
  } catch {
    // Channel creation is Android-only and may fail on other platforms.
  }
}

function permissionValue(status) {
  return status?.display || 'denied';
}

export async function getNativeNotificationPermission() {
  const plugin = await loadPlugin();
  if (!plugin) return 'unsupported';
  try {
    return permissionValue(await plugin.checkPermissions());
  } catch {
    return 'denied';
  }
}

export async function requestNativeNotificationPermission() {
  const plugin = await loadPlugin();
  if (!plugin) return 'unsupported';
  try {
    await ensureChannel(plugin);
    let status = await plugin.checkPermissions();
    if (permissionValue(status) !== 'granted') {
      status = await plugin.requestPermissions();
    }
    return permissionValue(status);
  } catch {
    return 'denied';
  }
}

/**
 * Runs once when the app opens: if the user already opted in to phone
 * notifications (pushEnabled), make sure permission is current; otherwise ask
 * once on a fresh install and let the caller enable the preference on grant.
 */
export async function bootstrapNativeNotifications({ preferences } = {}) {
  if (!isNativeShell()) return { available: false, permission: 'unsupported', enable: false };
  const plugin = await loadPlugin();
  if (!plugin) return { available: false, permission: 'unsupported', enable: false };

  if (preferences?.pushEnabled) {
    const permission = await requestNativeNotificationPermission();
    return { available: true, permission, enable: false };
  }

  let asked = false;
  try {
    asked = window.localStorage.getItem(ASKED_KEY) === '1';
  } catch {
    asked = false;
  }
  if (asked) {
    return { available: true, permission: await getNativeNotificationPermission(), enable: false };
  }

  try {
    window.localStorage.setItem(ASKED_KEY, '1');
  } catch {
    // Private storage is unavailable; still ask this session.
  }
  const permission = await requestNativeNotificationPermission();
  return { available: true, permission, enable: permission === 'granted' };
}

function isReminderDuplicate(notification) {
  if (notification.type !== 'reminder') return false;
  const reminderId = Number(notification.reminderId);
  return Number.isInteger(reminderId) && scheduledReminderIds.has(reminderId);
}

/**
 * Shows an immediate local notification for a realtime server notification
 * while the app is open. Scheduled reminders that the device already owns are
 * skipped so the phone does not ring twice for the same reminder.
 */
export async function showNativeNotification(notification, preferences) {
  if (!notification || !isNativeShell()) return false;
  if (!preferences?.pushEnabled) return false;
  if (isReminderDuplicate(notification)) return false;
  if (isWithinQuietHours(new Date(), preferences)) return false;

  const plugin = await loadPlugin();
  if (!plugin) return false;
  const permission = await getNativeNotificationPermission();
  if (permission !== 'granted') return false;
  await ensureChannel(plugin);

  const rawId = Number(notification.id);
  const id =
    IMMEDIATE_ID_BASE +
    (Math.abs(Number.isFinite(rawId) ? rawId : Date.now()) % 900000);

  try {
    await plugin.schedule({
      notifications: [
        {
          id,
          title: notification.title || 'MemoSpace',
          body: notification.body || '',
          channelId: NATIVE_NOTIFICATION_CHANNEL,
          smallIcon: 'ic_stat_memospace',
          iconColor: '#E16A3A',
          foreground: true,
          autoCancel: true,
          extra: { kind: NOTIFICATION_KIND, url: '/notifications' },
          schedule: { at: new Date(Date.now() + 150), allowWhileIdle: false },
          isExactNotification: false,
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

async function cancelPendingReminders(plugin) {
  try {
    const pending = await plugin.getPending();
    const ids = (pending?.notifications || [])
      .filter((entry) => entry?.extra?.kind === REMINDER_NOTIFICATION_KIND)
      .map((entry) => entry.id)
      .filter((id) => Number.isInteger(id));
    if (ids.length > 0) {
      await plugin.cancel({ notifications: ids.map((id) => ({ id })) });
    }
  } catch {
    // If pending notifications cannot be read, still allow new scheduling.
  }
}

async function checkExactAlarmAllowed(plugin) {
  try {
    if (typeof plugin.checkExactNotificationSetting !== 'function') return false;
    const setting = await plugin.checkExactNotificationSetting();
    return setting?.exact_alarm === 'granted';
  } catch {
    return false;
  }
}

async function doSyncReminderNotifications({ enabled = true, preferences = null } = {}) {
  if (!isNativeShell()) return { scheduled: 0 };
  const plugin = await loadPlugin();
  if (!plugin) return { scheduled: 0 };

  await cancelPendingReminders(plugin);
  scheduledReminderIds.clear();
  if (!enabled) return { scheduled: 0 };

  let permission = 'denied';
  try {
    permission = permissionValue(await plugin.checkPermissions());
  } catch {
    return { scheduled: 0, permission };
  }
  if (permission !== 'granted') return { scheduled: 0, permission };

  let reminders = [];
  try {
    const data = await listReminders({ status: 'active' });
    reminders = data?.reminders ?? [];
  } catch {
    return { scheduled: 0, permission };
  }

  await ensureChannel(plugin);
  const exact = await checkExactAlarmAllowed(plugin);
  const now = new Date();
  const notifications = [];
  const scheduledIds = [];

  for (const reminder of reminders) {
    if (notifications.length >= MAX_TOTAL_SCHEDULED) break;
    const occurrences = buildReminderOccurrences(reminder, {
      now,
      maxOccurrences: MAX_REMINDER_OCCURRENCES,
    });
    let scheduledForReminder = 0;
    for (const occurrence of occurrences) {
      if (notifications.length >= MAX_TOTAL_SCHEDULED) break;
      if (isWithinQuietHours(occurrence.at, preferences || {})) continue;
      notifications.push({
        id: REMINDER_ID_BASE + notifications.length,
        title: reminder.title || 'MemoSpace reminder',
        body: reminder.message || '',
        channelId: NATIVE_NOTIFICATION_CHANNEL,
        smallIcon: 'ic_stat_memospace',
        iconColor: '#E16A3A',
        foreground: true,
        autoCancel: true,
        extra: {
          kind: REMINDER_NOTIFICATION_KIND,
          reminderId: reminder.id,
          url: '/notifications',
        },
        schedule: { at: occurrence.at, allowWhileIdle: true },
        isExactNotification: exact,
      });
      scheduledForReminder += 1;
    }
    if (scheduledForReminder > 0) scheduledIds.push(Number(reminder.id));
  }

  if (notifications.length > 0) {
    try {
      await plugin.schedule({ notifications });
    } catch {
      return { scheduled: 0, permission };
    }
  }
  for (const id of scheduledIds) scheduledReminderIds.add(id);
  return { scheduled: notifications.length, permission, reminderIds: scheduledIds };
}

/**
 * Serializes syncs so overlapping launches/events cannot cancel each other's
 * newly scheduled reminders. Disabling cancels every pending local reminder.
 */
export function syncNativeReminderNotifications(options = {}) {
  const run = () => doSyncReminderNotifications(options);
  syncQueue = syncQueue.then(run, run);
  return syncQueue;
}

export function notifyReminderScheduleChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(REMINDERS_CHANGED_EVENT));
  }
}

export async function initNativeNotificationActions() {
  const plugin = await loadPlugin();
  if (!plugin?.addListener) return null;
  try {
    return await plugin.addListener('localNotificationActionPerformed', (event) => {
      const url = event?.notification?.extra?.url || '/notifications';
      if (typeof window !== 'undefined') window.location.assign(url);
    });
  } catch {
    return null;
  }
}
