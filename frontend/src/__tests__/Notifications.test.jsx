import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import Notifications from '../pages/Notifications.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  snoozeNotification,
  updateNotificationPreferences,
} from '../api/notifications.js';
import { deleteReminder, listReminders, updateReminder, createReminder } from '../api/reminders.js';
import { listTasks } from '../api/tasks.js';

jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));

jest.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: { id: 1, name: 'Ada Lovelace', email: 'ada@example.com' } }),
}));

jest.mock('../context/NotificationContext.jsx', () => ({
  useNotifications: jest.fn(),
}));

jest.mock('../api/notifications.js', () => ({
  listNotifications: jest.fn(),
  markAllNotificationsRead: jest.fn(),
  markNotificationRead: jest.fn(),
  snoozeNotification: jest.fn(),
  updateNotificationPreferences: jest.fn(),
}));

jest.mock('../api/reminders.js', () => ({
  createReminder: jest.fn(),
  deleteReminder: jest.fn(),
  listReminders: jest.fn(),
  updateReminder: jest.fn(),
}));

jest.mock('../api/tasks.js', () => ({ listTasks: jest.fn() }));

const PREFERENCES = {
  inAppEnabled: true,
  browserEnabled: false,
  emailEnabled: false,
  pushEnabled: false,
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
  timezone: 'UTC',
  taskDueRemindersEnabled: false,
  dailySummaryEnabled: false,
  weeklySummaryEnabled: false,
  summaryTime: '08:00',
  capabilities: {
    emailDeliveryAvailable: false,
    emailBlockedReason: 'Email delivery activates once the sender domain is verified',
    pushAvailable: false,
    pushBlockedReason: 'Push notifications need FCM/APNs credentials and are not configured',
  },
};

const REMINDER = {
  id: 11,
  taskId: 5,
  noteId: null,
  title: 'Review the plan',
  message: 'Bring notes',
  remindAt: '2026-12-20T10:00:00.000Z',
  timezone: 'UTC',
  repeatRule: 'weekly',
  repeatUntil: '2026-12-31',
  channels: ['in_app', 'email'],
  active: true,
  task: { id: 5, title: 'Write tests', status: 'pending', dueDate: null },
};

let notificationContext;

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/notifications']}>
      <Notifications />
    </MemoryRouter>,
  );
}

describe('Notifications page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    notificationContext = {
      unreadCount: 0,
      preferences: PREFERENCES,
      notificationTick: 0,
      setPreferences: jest.fn(),
      syncUnreadCount: jest.fn(),
      refreshUnread: jest.fn().mockResolvedValue(0),
      refreshPreferences: jest.fn().mockResolvedValue(PREFERENCES),
    };
    useNotifications.mockImplementation(() => notificationContext);
    listNotifications.mockResolvedValue({ notifications: [], total: 0, unreadCount: 0 });
    listReminders.mockResolvedValue({ reminders: [] });
    listTasks.mockResolvedValue({ tasks: [] });
    markAllNotificationsRead.mockResolvedValue({ updated: 0, unreadCount: 0 });
  });

  it('lists notifications, marks one read, snoozes another and shows delivery notes', async () => {
    const unread = {
      id: 1,
      type: 'reminder',
      title: 'Due reminder',
      body: 'Check the backlog',
      read: false,
      createdAt: '2026-12-19T10:00:00.000Z',
      deliveries: [
        { channel: 'in_app', status: 'delivered', detail: null },
        { channel: 'email', status: 'blocked_unverified', detail: null },
      ],
    };
    const read = {
      id: 2,
      type: 'daily_summary',
      title: 'Old summary',
      body: 'Tasks: 1 due today',
      read: true,
      createdAt: '2026-12-18T08:00:00.000Z',
      deliveries: [],
    };
    notificationContext.unreadCount = 1;
    listNotifications.mockResolvedValue({ notifications: [unread, read], total: 2, unreadCount: 1 });
    markNotificationRead.mockResolvedValue({
      notification: { ...unread, read: true },
      unreadCount: 0,
    });
    snoozeNotification.mockResolvedValue({
      notification: { ...read, snoozedUntil: '2026-12-19T12:00:00.000Z' },
      unreadCount: 0,
    });
    markAllNotificationsRead.mockResolvedValue({ updated: 1, unreadCount: 0 });

    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('Due reminder')).toBeInTheDocument();
    expect(screen.getByLabelText('1 unread')).toBeInTheDocument();
    expect(
      screen.getByText('Email delivery is blocked until the sender domain is verified.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mark read' }));
    await waitFor(() => expect(markNotificationRead).toHaveBeenCalledWith(1));
    await waitFor(() => expect(notificationContext.syncUnreadCount).toHaveBeenCalledWith(0));

    await user.selectOptions(screen.getByLabelText('Snooze Old summary'), '60');
    await waitFor(() => expect(snoozeNotification).toHaveBeenCalledWith(2, { minutes: 60 }));

    await user.click(screen.getByRole('button', { name: 'Mark all read' }));
    await waitFor(() => expect(markAllNotificationsRead).toHaveBeenCalled());
    expect(notificationContext.syncUnreadCount).toHaveBeenCalledWith(0);
  });

  it('shows the empty inbox state and opens the reminder dialog from it', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('No notifications yet')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Create a reminder' })[0]);
    expect(await screen.findByRole('heading', { name: 'New reminder' })).toBeInTheDocument();
  });

  it('creates a task-linked recurring reminder from the Reminders tab', async () => {
    listTasks.mockResolvedValue({ tasks: [{ id: 5, title: 'Write tests' }] });
    const saved = {
      ...REMINDER,
      title: 'Prepare release notes',
      taskId: 5,
      task: { id: 5, title: 'Write tests', status: 'pending', dueDate: null },
      repeatRule: 'daily',
      repeatUntil: null,
      channels: ['in_app', 'email'],
    };
    listReminders.mockImplementation(async () => {
      const created = createReminder.mock.calls.length > 0;
      return { reminders: created ? [saved] : [] };
    });
    createReminder.mockResolvedValue(saved);

    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('tab', { name: 'Reminders' }));
    await waitFor(() => expect(listReminders).toHaveBeenCalledWith({ status: 'active' }));
    expect(await screen.findByText('No reminders yet')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'New reminder' }));
    const dialog = await screen.findByRole('dialog', { name: 'New reminder' });
    await user.type(within(dialog).getByLabelText('Title'), 'Prepare release notes');
    await user.type(within(dialog).getByLabelText('Message (optional)'), 'Check the checklist');
    await user.selectOptions(within(dialog).getByLabelText('Linked task (optional)'), '5');
    expect(await within(dialog).findByRole('option', { name: 'Write tests' })).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText('Repeat'), 'daily');
    await user.click(within(dialog).getByLabelText('Email'));
    await user.click(within(dialog).getByRole('button', { name: 'Schedule reminder' }));

    await waitFor(() =>
      expect(createReminder).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Prepare release notes',
          message: 'Check the checklist',
          task_id: 5,
          timezone: 'UTC',
          repeat_rule: 'daily',
          repeat_until: null,
          channels: expect.arrayContaining(['in_app', 'email']),
        }),
      ),
    );
    const payload = createReminder.mock.calls[0][0];
    expect(payload.remind_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(await screen.findByText('Prepare release notes')).toBeInTheDocument();
  });

  it('edits, pauses and deletes a reminder with confirmation', async () => {
    listReminders.mockResolvedValue({ reminders: [REMINDER] });
    updateReminder
      .mockResolvedValueOnce({ ...REMINDER, title: 'Review the final plan' })
      .mockResolvedValueOnce({ ...REMINDER, active: false });
    deleteReminder.mockResolvedValue();

    const user = userEvent.setup();
    renderPage();
    await user.click(screen.getByRole('tab', { name: 'Reminders' }));

    expect(await screen.findByText('Review the plan')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit reminder' });
    const titleInput = within(dialog).getByLabelText('Title');
    await user.clear(titleInput);
    await user.type(titleInput, 'Review the final plan');
    await user.click(within(dialog).getByRole('button', { name: 'Save reminder' }));

    await waitFor(() =>
      expect(updateReminder).toHaveBeenCalledWith(
        11,
        expect.objectContaining({
          title: 'Review the final plan',
          timezone: 'UTC',
          repeat_rule: 'weekly',
          repeat_until: '2026-12-31',
          task_id: 5,
        }),
      ),
    );
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Edit reminder' })).not.toBeInTheDocument(),
    );

    await user.click(screen.getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(updateReminder).toHaveBeenLastCalledWith(11, { is_active: false }));

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete reminder?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete reminder' }));
    await waitFor(() => expect(deleteReminder).toHaveBeenCalledWith(11));
  });

  it('saves preferences including browser opt-in, email, quiet hours and summaries', async () => {
    const originalNotification = global.Notification;
    global.Notification = class NotificationMock {
      static permission = 'default';

      static requestPermission = jest.fn(async () => {
        global.Notification.permission = 'granted';
        return 'granted';
      });
    };

    const updated = {
      ...PREFERENCES,
      browserEnabled: true,
      emailEnabled: true,
      quietHoursEnabled: true,
      quietHoursStart: '23:00',
      quietHoursEnd: '06:00',
      timezone: 'Asia/Karachi',
      taskDueRemindersEnabled: true,
      dailySummaryEnabled: true,
      summaryTime: '09:30',
    };
    updateNotificationPreferences.mockResolvedValue(updated);

    try {
      const user = userEvent.setup();
      renderPage();
      await user.click(screen.getByRole('tab', { name: 'Preferences' }));

      expect(
        await screen.findByText(/Blocked until the sender domain is verified/),
      ).toBeInTheDocument();

      await user.click(screen.getByLabelText(/Browser notifications/));
      await waitFor(() => expect(global.Notification.requestPermission).toHaveBeenCalled());
      await waitFor(() => expect(screen.getByLabelText(/Browser notifications/)).toBeChecked());

      await user.click(screen.getByLabelText(/Email notifications/));
      await user.click(screen.getByLabelText('Enable quiet hours'));
      fireEvent.change(screen.getByLabelText('From'), { target: { value: '23:00' } });
      fireEvent.change(screen.getByLabelText('To'), { target: { value: '06:00' } });
      fireEvent.change(screen.getByLabelText('Timezone (IANA)'), {
        target: { value: 'Asia/Karachi' },
      });
      await user.click(screen.getByLabelText(/Due & overdue task alerts/));
      await user.click(screen.getByLabelText(/Daily task summary/));
      fireEvent.change(screen.getByLabelText('Summary time'), { target: { value: '09:30' } });

      await user.click(screen.getByRole('button', { name: 'Save preferences' }));

      await waitFor(() =>
        expect(updateNotificationPreferences).toHaveBeenCalledWith({
          inAppEnabled: true,
          browserEnabled: true,
          emailEnabled: true,
          pushEnabled: false,
          quietHoursEnabled: true,
          quietHoursStart: '23:00',
          quietHoursEnd: '06:00',
          timezone: 'Asia/Karachi',
          taskDueRemindersEnabled: true,
          dailySummaryEnabled: true,
          weeklySummaryEnabled: false,
          summaryTime: '09:30',
        }),
      );
      expect(notificationContext.setPreferences).toHaveBeenCalledWith(updated);
    } finally {
      global.Notification = originalNotification;
    }
  });
});
