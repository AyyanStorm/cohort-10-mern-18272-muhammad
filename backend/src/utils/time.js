/**
 * Timezone-aware helpers for reminders and summaries. All instants are stored
 * in UTC; user-facing wall-clock times (reminder time, quiet hours, summaries)
 * are interpreted in the user's IANA timezone.
 */

export const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeZone(timeZone) {
  if (typeof timeZone !== 'string' || timeZone.trim() === '') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

function zonedFormatter(timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
  });
}

export function getZonedParts(date, timeZone = 'UTC') {
  const safeZone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = zonedFormatter(safeZone).formatToParts(date instanceof Date ? date : new Date(date));
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: Number(get('hour')),
    minute: Number(get('minute')),
    second: Number(get('second')),
    weekday: get('weekday') || '',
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

/**
 * Convert a wall-clock date/time in `timeZone` into the corresponding UTC Date.
 * The offset is computed twice so DST boundaries use the offset in effect after
 * the adjustment.
 */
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

export function localTimeString(date, timeZone = 'UTC') {
  const { hour, minute } = getZonedParts(date, timeZone);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function addDaysToDateString(dateString, days) {
  const [year, month, day] = String(dateString).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(
    date.getUTCDate(),
  ).padStart(2, '0')}`;
}

export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isWithinQuietHours(now, start, end, timeZone = 'UTC') {
  if (!TIME_PATTERN.test(start || '') || !TIME_PATTERN.test(end || '') || start === end) {
    return false;
  }
  const { hour, minute } = getZonedParts(now, timeZone);
  const current = hour * 60 + minute;
  const [startHour, startMinute] = start.split(':').map(Number);
  const [endHour, endMinute] = end.split(':').map(Number);
  const from = startHour * 60 + startMinute;
  const to = endHour * 60 + endMinute;
  // Quiet hours may wrap midnight (22:00 -> 07:00).
  if (from < to) return current >= from && current < to;
  return current >= from || current < to;
}

/**
 * Compute the next occurrence of a reminder in its own timezone. Returns null
 * when the rule does not repeat or the next occurrence is past `repeatUntil`.
 */
export function computeNextOccurrence(remindAt, timeZone, repeatRule, repeatUntil) {
  if (!repeatRule || repeatRule === 'none') return null;
  const zone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = getZonedParts(new Date(remindAt), zone);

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

function addDays(year, month, day, days) {
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
}

function isWeekend(year, month, day) {
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 || weekday === 6;
}

/** ISO-8601 week key such as 2026-W03, computed from a local YYYY-MM-DD date. */
export function isoWeekKey(dateString) {
  const [year, month, day] = String(dateString).split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const dayNumber = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNumber);
  const weekYear = date.getUTCFullYear();
  const yearStart = new Date(Date.UTC(weekYear, 0, 1));
  const week = Math.ceil(((date - yearStart) / 86400000 + 1) / 7);
  return `${weekYear}-W${String(week).padStart(2, '0')}`;
}

export function toUtcDate(value) {
  if (value instanceof Date) return value;
  if (typeof value === 'number') return new Date(value);
  if (typeof value === 'string') {
    const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
    return new Date(normalized);
  }
  return new Date(value);
}
