import { isoToZonedWallTime, localTimezone, zonedWallTimeToIso } from './notifications.js';

export const EVENT_COLOR_OPTIONS = [
  { value: 'orange', label: 'Ember' },
  { value: 'amber', label: 'Amber' },
  { value: 'green', label: 'Sage' },
  { value: 'blue', label: 'Sky' },
  { value: 'purple', label: 'Violet' },
  { value: 'red', label: 'Coral' },
  { value: 'gray', label: 'Slate' },
];

export function todayDateKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

export function startOfMonth(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function addMonths(date, amount) {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

export function monthLabel(date) {
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(date);
}

export function dateKey(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function parseDateKey(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  if (!match) return null;
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export function addDaysDateString(key, amount) {
  const parsed = parseDateKey(key);
  if (!parsed) return '';
  const date = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + amount));
  return dateKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

/** Calendar grid of 6 weeks (42 cells) starting Sunday, covering the month. */
export function buildMonthGrid(year, monthIndex) {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const firstWeekday = first.getUTCDay();
  const start = new Date(Date.UTC(year, monthIndex, 1 - firstWeekday));
  const cells = [];
  for (let index = 0; index < 42; index += 1) {
    const current = new Date(start.getTime() + index * 86400000);
    const key = dateKey(current.getUTCFullYear(), current.getUTCMonth() + 1, current.getUTCDate());
    cells.push({
      key,
      day: current.getUTCDate(),
      inMonth: current.getUTCMonth() === monthIndex,
    });
  }
  return cells;
}

/** UTC ISO range that safely covers every local day shown in the month grid. */
export function monthRangeIso(year, monthIndex) {
  const from = new Date(Date.UTC(year, monthIndex, 1) - 3 * 86400000).toISOString();
  const to = new Date(Date.UTC(year, monthIndex + 1, 8)).toISOString();
  return { from, to };
}

export function agendaRangeIso(days = 45) {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + days * 86400000);
  return { from: from.toISOString(), to: to.toISOString() };
}

/** Date key (YYYY-MM-DD) for an instant in the event's own IANA timezone. */
export function localDateKeyFor(iso, timeZone = 'UTC') {
  const wall = isoToZonedWallTime(iso, timeZone);
  return wall ? wall.slice(0, 10) : '';
}

export function eventDateKey(event) {
  return localDateKeyFor(event.startAt, event.timezone || 'UTC');
}

export function formatEventTime(event) {
  if (!event) return '';
  if (event.allDay) return 'All day';
  const zone = event.timezone || 'UTC';
  const formatter = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zone,
  });
  return `${formatter.format(new Date(event.startAt))} – ${formatter.format(new Date(event.endAt))}`;
}

export function formatEventDate(event) {
  if (!event) return '';
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: event.timezone || 'UTC',
  }).format(new Date(event.startAt));
}

export function formatDayLabel(key) {
  const parsed = parseDateKey(key);
  if (!parsed) return '';
  const date = new Date(parsed.year, parsed.month - 1, parsed.day);
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

export function defaultEventForm(initialDate, timeZone = localTimezone()) {
  const date = initialDate || todayDateKey();
  return {
    startDate: date,
    startTime: '09:00',
    endDate: date,
    endTime: '10:00',
    timezone: timeZone || localTimezone() || 'UTC',
  };
}

/** Build UTC start/end ISO strings for an event form, inclusive all-day end date. */
export function eventFormToPayload(form) {
  const zone = form.timezone || 'UTC';
  if (form.allDay) {
    const startIso = zonedWallTimeToIso(`${form.startDate}T00:00`, zone);
    const endIso = zonedWallTimeToIso(`${addDaysDateString(form.endDate, 1)}T00:00`, zone);
    return { startAt: startIso, endAt: endIso };
  }
  return {
    startAt: zonedWallTimeToIso(`${form.startDate}T${form.startTime}`, zone),
    endAt: zonedWallTimeToIso(`${form.endDate}T${form.endTime}`, zone),
  };
}

export function formFromEvent(event) {
  const zone = event?.timezone || localTimezone();
  if (!event) return { ...defaultEventForm(todayDateKey(), zone), allDay: false };
  const startWall = isoToZonedWallTime(event.startAt, zone);
  const endWall = isoToZonedWallTime(event.endAt, zone);
  const startDate = startWall.slice(0, 10);
  const startTime = startWall.slice(11, 16) || '09:00';
  let endDate = endWall.slice(0, 10);
  const endTime = endWall.slice(11, 16) || '10:00';
  if (event.allDay && endDate > startDate) endDate = addDaysDateString(endDate, -1);
  if (endDate < startDate) endDate = startDate;
  return {
    startDate,
    startTime,
    endDate,
    endTime,
    timezone: zone,
    allDay: Boolean(event.allDay),
  };
}

/** Shift an event to another local date while preserving its time-of-day and duration. */
export function shiftEventToDate(event, targetKey) {
  const currentKey = eventDateKey(event);
  const from = parseDateKey(currentKey);
  const to = parseDateKey(targetKey);
  if (!from || !to) return null;
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day);
  const toUtc = Date.UTC(to.year, to.month - 1, to.day);
  const deltaMs = toUtc - fromUtc;
  return {
    start_at: new Date(new Date(event.startAt).getTime() + deltaMs).toISOString(),
    end_at: new Date(new Date(event.endAt).getTime() + deltaMs).toISOString(),
  };
}

export function weekRangeIso(dateKeyValue) {
  const parsed = parseDateKey(dateKeyValue) || parseDateKey(todayDateKey());
  const base = new Date(parsed.year, parsed.month - 1, parsed.day);
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay());
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  return { from: new Date(start.getTime() - 86400000).toISOString(), to: new Date(end.getTime() + 86400000).toISOString() };
}

export function yearRangeIso(year) {
  return {
    from: new Date(Date.UTC(year, 0, 1) - 3 * 86400000).toISOString(),
    to: new Date(Date.UTC(year + 1, 1, 8)).toISOString(),
  };
}
