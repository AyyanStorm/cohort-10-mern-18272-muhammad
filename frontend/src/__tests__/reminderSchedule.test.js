import {
  buildReminderOccurrences,
  computeNextOccurrence,
  isWithinQuietHours,
} from '../utils/reminderSchedule.js';

function iso(date) {
  return date ? date.toISOString() : null;
}

describe('reminder schedule helpers', () => {
  test('computes daily, weekly, monthly and weekday next occurrences', () => {
    expect(iso(computeNextOccurrence('2026-12-20T10:00:00.000Z', 'UTC', 'daily'))).toBe(
      '2026-12-21T10:00:00.000Z',
    );
    expect(iso(computeNextOccurrence('2026-12-20T10:00:00.000Z', 'UTC', 'weekly'))).toBe(
      '2026-12-27T10:00:00.000Z',
    );
    expect(iso(computeNextOccurrence('2026-01-31T10:00:00.000Z', 'UTC', 'monthly'))).toBe(
      '2026-02-28T10:00:00.000Z',
    );
    // 2026-12-18 is a Friday; weekdays jumps to Monday.
    expect(iso(computeNextOccurrence('2026-12-18T10:00:00.000Z', 'UTC', 'weekdays'))).toBe(
      '2026-12-21T10:00:00.000Z',
    );
    expect(computeNextOccurrence('2026-12-18T10:00:00.000Z', 'UTC', 'none')).toBeNull();
  });

  test('keeps the wall clock time across a DST change and honours repeatUntil', () => {
    expect(
      iso(computeNextOccurrence('2026-03-07T17:00:00.000Z', 'America/New_York', 'daily')),
    ).toBe('2026-03-08T16:00:00.000Z');
    expect(
      iso(computeNextOccurrence('2026-12-20T10:00:00.000Z', 'UTC', 'daily', '2026-12-21')),
    ).toBe('2026-12-21T10:00:00.000Z');
    expect(
      computeNextOccurrence('2026-12-21T10:00:00.000Z', 'UTC', 'daily', '2026-12-21'),
    ).toBeNull();
  });

  test('builds upcoming occurrences for future, repeating and paused reminders', () => {
    const now = new Date('2026-12-20T09:00:00.000Z');

    expect(
      buildReminderOccurrences(
        {
          active: true,
          remindAt: '2026-12-20T10:00:00.000Z',
          timezone: 'UTC',
          repeatRule: 'daily',
        },
        { now, maxOccurrences: 3 },
      ).map((item) => iso(item.at)),
    ).toEqual(['2026-12-20T10:00:00.000Z', '2026-12-21T10:00:00.000Z', '2026-12-22T10:00:00.000Z']);

    // A repeating reminder whose stored time is already past advances to the next future slot.
    expect(
      buildReminderOccurrences(
        {
          active: true,
          remindAt: '2026-12-18T10:00:00.000Z',
          timezone: 'UTC',
          repeatRule: 'daily',
        },
        { now, maxOccurrences: 2 },
      ).map((item) => iso(item.at)),
    ).toEqual(['2026-12-20T10:00:00.000Z', '2026-12-21T10:00:00.000Z']);

    expect(
      buildReminderOccurrences(
        {
          active: true,
          remindAt: '2026-12-19T10:00:00.000Z',
          timezone: 'UTC',
          repeatRule: 'none',
        },
        { now },
      ),
    ).toEqual([]);
    expect(
      buildReminderOccurrences(
        {
          active: false,
          remindAt: '2026-12-21T10:00:00.000Z',
          timezone: 'UTC',
          repeatRule: 'none',
        },
        { now },
      ),
    ).toEqual([]);
  });

  test('detects quiet hours including a window that wraps midnight', () => {
    const preferences = {
      quietHoursEnabled: true,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      timezone: 'UTC',
    };
    expect(isWithinQuietHours(new Date('2026-12-20T23:00:00.000Z'), preferences)).toBe(true);
    expect(isWithinQuietHours(new Date('2026-12-20T06:59:00.000Z'), preferences)).toBe(true);
    expect(isWithinQuietHours(new Date('2026-12-20T07:00:00.000Z'), preferences)).toBe(false);
    expect(isWithinQuietHours(new Date('2026-12-20T12:00:00.000Z'), preferences)).toBe(false);
    expect(
      isWithinQuietHours(new Date('2026-12-20T23:00:00.000Z'), {
        ...preferences,
        quietHoursEnabled: false,
      }),
    ).toBe(false);
  });
});
