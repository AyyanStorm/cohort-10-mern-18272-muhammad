import { listReminders } from '../api/reminders.js';
import {
  bootstrapNativeNotifications,
  IMMEDIATE_ID_BASE,
  NATIVE_NOTIFICATION_CHANNEL,
  REMINDER_ID_BASE,
  showNativeNotification,
  syncNativeReminderNotifications,
} from '../utils/nativeNotifications.js';

jest.mock('../api/reminders.js', () => ({ listReminders: jest.fn() }));

const mockPlugin = {
  createChannel: jest.fn(),
  checkPermissions: jest.fn(),
  requestPermissions: jest.fn(),
  schedule: jest.fn(),
  getPending: jest.fn(),
  cancel: jest.fn(),
  checkExactNotificationSetting: jest.fn(),
  addListener: jest.fn(),
};

jest.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: mockPlugin,
}));

const PREFERENCES = {
  pushEnabled: true,
  quietHoursEnabled: false,
  timezone: 'UTC',
};

describe('native local notifications', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    window.Capacitor = { isNativePlatform: () => true };
    localStorage.clear();
    mockPlugin.createChannel.mockResolvedValue();
    mockPlugin.checkPermissions.mockResolvedValue({ display: 'granted' });
    mockPlugin.requestPermissions.mockResolvedValue({ display: 'granted' });
    mockPlugin.schedule.mockResolvedValue({ notifications: [] });
    mockPlugin.getPending.mockResolvedValue({ notifications: [] });
    mockPlugin.cancel.mockResolvedValue();
    mockPlugin.checkExactNotificationSetting.mockResolvedValue({ exact_alarm: 'denied' });
    listReminders.mockResolvedValue({ reminders: [] });
    // Clear any reminder ids left by a previous test.
    await syncNativeReminderNotifications({ enabled: false });
    jest.clearAllMocks();
  });

  afterEach(() => {
    delete window.Capacitor;
  });

  test('asks once on a fresh install and reports whether it can enable phone notifications', async () => {
    mockPlugin.checkPermissions.mockResolvedValueOnce({ display: 'prompt' });
    const boot = await bootstrapNativeNotifications({
      preferences: { ...PREFERENCES, pushEnabled: false },
    });
    expect(boot).toEqual({ available: true, permission: 'granted', enable: true });
    expect(mockPlugin.requestPermissions).toHaveBeenCalledTimes(1);
    expect(mockPlugin.createChannel).toHaveBeenCalledWith(
      expect.objectContaining({ id: NATIVE_NOTIFICATION_CHANNEL }),
    );

    const second = await bootstrapNativeNotifications({
      preferences: { ...PREFERENCES, pushEnabled: false },
    });
    expect(second.enable).toBe(false);
    expect(mockPlugin.requestPermissions).toHaveBeenCalledTimes(1);
  });

  test('shows an immediate tray notification only when phone notifications are enabled', async () => {
    const notification = { id: 41, type: 'task_due', title: 'Task due today', body: 'Finish it' };

    expect(await showNativeNotification(notification, { ...PREFERENCES, pushEnabled: false })).toBe(
      false,
    );
    expect(mockPlugin.schedule).not.toHaveBeenCalled();

    expect(await showNativeNotification(notification, PREFERENCES)).toBe(true);
    const payload = mockPlugin.schedule.mock.calls[0][0].notifications[0];
    expect(payload).toEqual(
      expect.objectContaining({
        id: expect.any(Number),
        title: 'Task due today',
        body: 'Finish it',
        channelId: NATIVE_NOTIFICATION_CHANNEL,
      }),
    );
    expect(payload.id).toBeGreaterThanOrEqual(IMMEDIATE_ID_BASE);
    expect(payload.schedule.at).toBeInstanceOf(Date);
  });

  test('schedules active reminder occurrences, cancels old ones and avoids duplicate tray alerts', async () => {
    mockPlugin.getPending.mockResolvedValue({
      notifications: [
        { id: 100001, extra: { kind: 'memospace-reminder' } },
        { id: 2000001, extra: { kind: 'memospace-notification' } },
      ],
    });
    listReminders.mockResolvedValue({
      reminders: [
        {
          id: 7,
          title: 'Pay the bill',
          message: 'Before midnight',
          active: true,
          remindAt: new Date(Date.now() + 3600_000).toISOString(),
          timezone: 'UTC',
          repeatRule: 'none',
        },
      ],
    });

    const result = await syncNativeReminderNotifications({ enabled: true, preferences: PREFERENCES });
    expect(result.scheduled).toBe(1);
    expect(mockPlugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: 100001 }] });
    const scheduled = mockPlugin.schedule.mock.calls[0][0].notifications;
    expect(scheduled).toHaveLength(1);
    expect(scheduled[0]).toEqual(
      expect.objectContaining({
        id: REMINDER_ID_BASE,
        title: 'Pay the bill',
        body: 'Before midnight',
        channelId: NATIVE_NOTIFICATION_CHANNEL,
        isExactNotification: false,
      }),
    );
    expect(scheduled[0].extra).toEqual(
      expect.objectContaining({ kind: 'memospace-reminder', reminderId: 7 }),
    );

    const duplicate = await showNativeNotification(
      { id: 99, type: 'reminder', reminderId: 7, title: 'Pay the bill', body: 'Before midnight' },
      PREFERENCES,
    );
    expect(duplicate).toBe(false);

    await syncNativeReminderNotifications({ enabled: false, preferences: PREFERENCES });
    expect(mockPlugin.cancel).toHaveBeenLastCalledWith({ notifications: [{ id: 100001 }] });
  });

  test('skips occurrences during quiet hours and stops when permission is denied', async () => {
    listReminders.mockResolvedValue({
      reminders: [
        {
          id: 8,
          title: 'Quiet reminder',
          active: true,
          remindAt: '2027-01-10T23:30:00.000Z',
          timezone: 'UTC',
          repeatRule: 'none',
        },
      ],
    });

    const quiet = await syncNativeReminderNotifications({
      enabled: true,
      preferences: {
        ...PREFERENCES,
        quietHoursEnabled: true,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
      },
    });
    expect(quiet.scheduled).toBe(0);
    expect(mockPlugin.schedule).not.toHaveBeenCalled();

    mockPlugin.checkPermissions.mockResolvedValue({ display: 'denied' });
    const denied = await syncNativeReminderNotifications({ enabled: true, preferences: PREFERENCES });
    expect(denied.scheduled).toBe(0);
    expect(denied.permission).toBe('denied');
  });
});
