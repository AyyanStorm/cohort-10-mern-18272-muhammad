import {
  defaultReminderWallTime,
  formatInTimeZone,
  isoToZonedWallTime,
  timeZoneOptions,
  zonedWallTimeToIso,
} from '../utils/notifications.js';

describe('notification time helpers', () => {
  it('converts wall time in a timezone to UTC ISO and back across a DST change', () => {
    expect(zonedWallTimeToIso('2026-03-08T12:00', 'America/New_York')).toBe(
      '2026-03-08T16:00:00.000Z',
    );
    expect(zonedWallTimeToIso('2026-03-07T12:00', 'America/New_York')).toBe(
      '2026-03-07T17:00:00.000Z',
    );
    expect(isoToZonedWallTime('2026-03-08T16:00:00.000Z', 'America/New_York')).toBe(
      '2026-03-08T12:00',
    );
    expect(zonedWallTimeToIso('bad-value', 'UTC')).toBe('');
    expect(zonedWallTimeToIso('2026-03-08T12:00', 'Not/AZone')).toBe('');
  });

  it('formats instants in the requested timezone and builds a future default', () => {
    expect(
      formatInTimeZone('2026-12-19T10:00:00.000Z', 'Asia/Karachi', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
    ).toContain('Sat');
    expect(defaultReminderWallTime('UTC')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    expect(timeZoneOptions()).toContain('UTC');
  });
});
