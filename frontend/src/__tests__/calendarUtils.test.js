import {
  addDaysDateString,
  buildMonthGrid,
  eventFormToPayload,
  eventDateKey,
  formFromEvent,
  monthRangeIso,
} from '../utils/calendar.js';

describe('calendar utilities', () => {
  it('builds a 42-cell month grid starting on Sunday', () => {
    const cells = buildMonthGrid(2026, 11); // December 2026 starts on Tuesday
    expect(cells).toHaveLength(42);
    expect(cells[0].key).toBe('2026-11-29');
    expect(cells[0].inMonth).toBe(false);
    expect(cells[2].key).toBe('2026-12-01');
    expect(cells[2].inMonth).toBe(true);
    expect(cells[32].key).toBe('2026-12-31');
    expect(cells[33].key).toBe('2027-01-01');
  });

  it('builds an overlap-safe UTC query range around a month', () => {
    const range = monthRangeIso(2026, 11);
    expect(new Date(range.from).toISOString()).toBe('2026-11-28T00:00:00.000Z');
    expect(new Date(range.to).toISOString()).toBe('2027-01-08T00:00:00.000Z');
  });

  it('converts timed events in the chosen timezone', () => {
    const payload = eventFormToPayload({
      allDay: false,
      startDate: '2026-12-20',
      startTime: '09:30',
      endDate: '2026-12-20',
      endTime: '11:00',
      timezone: 'Asia/Karachi',
    });
    expect(payload).toEqual({
      startAt: '2026-12-20T04:30:00.000Z',
      endAt: '2026-12-20T06:00:00.000Z',
    });
  });

  it('treats an all-day end date as inclusive and round-trips the form', () => {
    const payload = eventFormToPayload({
      allDay: true,
      startDate: '2026-12-24',
      endDate: '2026-12-25',
      timezone: 'Asia/Karachi',
    });
    expect(payload).toEqual({
      startAt: '2026-12-23T19:00:00.000Z',
      endAt: '2026-12-25T19:00:00.000Z',
    });
    const form = formFromEvent({
      startAt: payload.startAt,
      endAt: payload.endAt,
      timezone: 'Asia/Karachi',
      allDay: true,
    });
    expect(form.startDate).toBe('2026-12-24');
    expect(form.endDate).toBe('2026-12-25');
    expect(form.allDay).toBe(true);
  });

  it('computes local date keys in the event timezone and adds days safely', () => {
    expect(eventDateKey({ startAt: '2026-12-23T20:00:00.000Z', timezone: 'Asia/Karachi' })).toBe(
      '2026-12-24',
    );
    expect(addDaysDateString('2026-12-31', 1)).toBe('2027-01-01');
  });
});
