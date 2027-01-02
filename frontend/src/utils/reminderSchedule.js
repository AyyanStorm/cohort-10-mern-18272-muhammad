/**
 * Pure reminder scheduling helpers for native local notifications. Mirrors the
 * server's timezone and repeat-rule rules so a reminder fires at the same wall
 * clock time whether the notification is delivered by the server or by the
 * device's local scheduler.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function toDate(value) {
  return value instanceof Date ? value : new Date(value);
}

export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.trim() === '') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function getZonedParts(date, timeZone = 'UTC') {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: safeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(toDate(date));
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    second: Number(get('second')),
  };
}

function getOffsetMs(utcDate, timeZone) {
  const parts = getZonedParts(utcDate, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return asUtc - utcDate.getTime();
}

export function zonedDateTimeToUtc(
  { year, month, day, hour = 0, minute = 0, second = 0 },
  timeZone = 'UTC',
) {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const wallAsUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  let offset = getOffsetMs(new Date(wallAsUtc), safeZone);
  let timestamp = wallAsUtc - offset;
  offset = getOffsetMs(new Date(timestamp), safeZone);
  timestamp = wallAsUtc - offset;
  return new Date(timestamp);
}

export function localDateString(date, timeZone = 'UTC') {
  const { year, month, day } = getZonedParts(date, timeZone);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function addDays(year, month, day, days) {
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function isWeekend(year, month, day) {
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 || weekday === 6;
}

export function computeNextOccurrence(remindAt, timeZone, repeatRule, repeatUntil) {
  if (!repeatRule || repeatRule === 'none') return null;
  const zone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = getZonedParts(toDate(remindAt), zone);
  let { year, month, day } = parts;
  const { hour, minute, second } = parts;

  if (repeatRule === 'daily') {
    [year, month, day] = addDays(year, month, day, 1);
  } else if (repeatRule === 'weekly') {
    [year, month, day] = addDays(year, month, day, 7);
  } else if (repeatRule === 'monthly') {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    day = Math.min(day, daysInMonth(year, month));
  } else if (repeatRule === 'weekdays') {
    let guard = 0;
    do {
      [year, month, day] = addDays(year, month, day, 1);
      guard += 1;
    } while (guard < 10 && isWeekend(year, month, day));
  } else {
    return null;
  }

  const nextLocalDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  if (repeatUntil && nextLocalDate > String(repeatUntil).slice(0, 10)) return null;

  return zonedDateTimeToUtc({ year, month, day, hour, minute, second }, zone);
}

/**
 * Returns upcoming local occurrences for an active reminder: at most
 * `maxOccurrences` within `horizonDays`, skipping occurrences already in the
 * past (the server owns overdue processing).
 */
export function buildReminderOccurrences(
  reminder,
  { now = new Date(), horizonDays = 400, maxOccurrences = 16 } = {},
) {
  if (!reminder || reminder.active === false) return [];
  const first = toDate(reminder.remindAt);
  if (Number.isNaN(first.getTime())) return [];

  const zone = reminder.timezone || 'UTC';
  const rule = reminder.repeatRule || 'none';
  const until = reminder.repeatUntil ? String(reminder.repeatUntil).slice(0, 10) : null;
  const nowMs = toDate(now).getTime();
  const horizonMs = nowMs + horizonDays * DAY_MS;
  const occurrences = [];

  let current = first;
  let guard = 0;
  while (occurrences.length < maxOccurrences && guard < 400) {
    guard += 1;
    if (!current || Number.isNaN(current.getTime())) break;
    if (until && localDateString(current, zone) > until) break;

    const time = current.getTime();
    if (time > nowMs) {
      if (time > horizonMs) break;
      occurrences.push({ at: new Date(time), localDate: localDateString(current, zone) });
      if (rule === 'none') break;
    } else if (rule === 'none') {
      break;
    }

    current = computeNextOccurrence(current, zone, rule, until);
    if (!current) break;
  }

  return occurrences;
}

export function isWithinQuietHours(
  date,
  { quietHoursEnabled, quietHoursStart, quietHoursEnd, timezone } = {},
) {
  if (
    !quietHoursEnabled ||
    !TIME_PATTERN.test(quietHoursStart || '') ||
    !TIME_PATTERN.test(quietHoursEnd || '') ||
    quietHoursStart === quietHoursEnd
  ) {
    return false;
  }
  const { hour, minute } = getZonedParts(toDate(date), timezone || 'UTC');
  const current = hour * 60 + minute;
  const [startHour, startMinute] = quietHoursStart.split(':').map(Number);
  const [endHour, endMinute] = quietHoursEnd.split(':').map(Number);
  const from = startHour * 60 + startMinute;
  const to = endHour * 60 + endMinute;
  if (from < to) return current >= from && current < to;
  return current >= from || current < to;
}
