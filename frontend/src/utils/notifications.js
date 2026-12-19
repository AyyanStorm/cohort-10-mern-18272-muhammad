/**
 * Timezone and browser-notification helpers for the reminders/notification
 * center. Server stores reminders in UTC; the form edits wall-clock time in the
 * user's chosen IANA timezone.
 */

export function localTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function timeZoneOptions() {
  try {
    if (typeof Intl.supportedValuesOf === 'function') {
      const zones = Intl.supportedValuesOf('timeZone');
      return zones.includes('UTC') ? zones : ['UTC', ...zones];
    }
  } catch {
    // Fall through to the short list.
  }
  return [
    'UTC',
    'Asia/Karachi',
    'Asia/Kolkata',
    'Asia/Dubai',
    'Europe/London',
    'Europe/Berlin',
    'America/New_York',
    'America/Chicago',
    'America/Los_Angeles',
    'Australia/Sydney',
  ];
}

function partsFor(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const map = {};
  for (const part of parts) map[part.type] = part.value;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

function offsetMs(date, timeZone) {
  const parts = partsFor(date, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - date.getTime();
}

/** Convert "YYYY-MM-DDTHH:mm" wall time in `timeZone` to an ISO UTC string. */
export function zonedWallTimeToIso(wallTime, timeZone = 'UTC') {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(wallTime ?? ''));
  if (!match) return '';
  const [, year, month, day, hour, minute] = match.map(Number);
  let zone = timeZone || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(new Date());
  } catch {
    return '';
  }
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  let offset = offsetMs(new Date(wallAsUtc), zone);
  let timestamp = wallAsUtc - offset;
  offset = offsetMs(new Date(timestamp), zone);
  timestamp = wallAsUtc - offset;
  return new Date(timestamp).toISOString();
}

/** Convert an ISO instant to "YYYY-MM-DDTHH:mm" for a datetime-local input. */
export function isoToZonedWallTime(iso, timeZone = 'UTC') {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  let zone = timeZone || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(date);
  } catch {
    zone = 'UTC';
  }
  const { year, month, day, hour, minute } = partsFor(date, zone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(
    hour,
  ).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function defaultReminderWallTime(timeZone = 'UTC') {
  const future = new Date(Date.now() + 60 * 60 * 1000);
  // Round to the next 5 minutes so the input is easy to adjust.
  future.setMinutes(Math.ceil(future.getMinutes() / 5) * 5, 0, 0);
  return isoToZonedWallTime(future.toISOString(), timeZone);
}

export function formatInTimeZone(iso, timeZone, options = {}) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  let zone = timeZone || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone }).format(date);
  } catch {
    zone = 'UTC';
  }
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zone,
    ...options,
  }).format(date);
}

export function secondsUntil(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 0;
  return Math.max(0, Math.floor((date.getTime() - Date.now()) / 1000));
}

export function browserNotificationSupport() {
  if (typeof window === 'undefined') return 'unsupported';
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission || 'default';
}

async function registerNotificationWorker() {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/notification-sw.js');
  } catch {
    return null;
  }
}

export async function requestBrowserNotificationPermission() {
  if (browserNotificationSupport() === 'unsupported') return 'unsupported';
  if (Notification.permission === 'granted') {
    await registerNotificationWorker();
    return 'granted';
  }
  if (Notification.permission === 'denied') return 'denied';
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') await registerNotificationWorker();
    return permission;
  } catch {
    return 'denied';
  }
}

export async function showBrowserNotification(notification, preferences) {
  if (!notification || !preferences?.browserEnabled) return false;
  if (browserNotificationSupport() !== 'granted') return false;
  // Quiet hours and disabled browser channels are recorded by the server; only
  // show when the browser delivery was actually dispatched.
  const browserDelivery = notification.deliveries?.find(
    (delivery) => delivery.channel === 'browser' && delivery.status === 'dispatched',
  );
  if (!browserDelivery) return false;

  const title = notification.title || 'MemoSpace reminder';
  const options = {
    body: notification.body || '',
    tag: `memospace-notification-${notification.id}`,
    data: { url: '/notifications' },
  };
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration?.showNotification) {
        await registration.showNotification(title, options);
        return true;
      }
    }
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}

export function listTimeZonesForDatalist() {
  return timeZoneOptions();
}
