import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';

import { NotificationProvider, useNotifications } from '../context/NotificationContext.jsx';
import {
  getNotificationPreferences,
  getUnreadNotificationCount,
} from '../api/notifications.js';
import { showNativeNotification, syncNativeReminderNotifications } from '../utils/nativeNotifications.js';
import { showBrowserNotification } from '../utils/notifications.js';

const mockUser = { id: 7, email: 'ada@example.com' };
jest.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: mockUser }),
}));

let mockSocket;
jest.mock('../context/SocketContext.jsx', () => ({
  useSocket: () => ({ socket: mockSocket }),
}));

jest.mock('../api/notifications.js', () => ({
  getNotificationPreferences: jest.fn(),
  getUnreadNotificationCount: jest.fn(),
  updateNotificationPreferences: jest.fn(),
}));

jest.mock('../utils/notifications.js', () => ({
  showBrowserNotification: jest.fn(),
}));

jest.mock('../utils/nativeNotifications.js', () => ({
  REMINDERS_CHANGED_EVENT: 'memospace:reminders-changed',
  bootstrapNativeNotifications: jest.fn().mockResolvedValue({
    available: false,
    permission: 'unsupported',
    enable: false,
  }),
  showNativeNotification: jest.fn(),
  syncNativeReminderNotifications: jest.fn().mockResolvedValue({ scheduled: 0 }),
}));

const PREFERENCES = {
  inAppEnabled: true,
  browserEnabled: true,
  timezone: 'UTC',
};

function Probe() {
  const { unreadCount, preferences, notificationTick, syncUnreadCount } = useNotifications();
  return (
    <div>
      <span data-testid="unread">{unreadCount}</span>
      <span data-testid="tick">{notificationTick}</span>
      <span data-testid="zone">{preferences?.timezone ?? 'none'}</span>
      <button type="button" onClick={() => syncUnreadCount(9)}>
        set nine
      </button>
    </div>
  );
}

describe('NotificationContext', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSocket = { on: jest.fn(), off: jest.fn() };
    getUnreadNotificationCount.mockResolvedValue({ unreadCount: 2 });
    getNotificationPreferences.mockResolvedValue(PREFERENCES);
  });

  it('loads unread count and preferences, then reacts to realtime notifications', async () => {
    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );

    await waitFor(() => expect(screen.getByTestId('unread')).toHaveTextContent('2'));
    await waitFor(() => expect(screen.getByTestId('zone')).toHaveTextContent('UTC'));
    expect(mockSocket.on).toHaveBeenCalledWith('notification:new', expect.any(Function));

    const handler = mockSocket.on.mock.calls.find(([event]) => event === 'notification:new')[1];
    const notification = {
      id: 41,
      title: 'Task due today',
      body: 'Finish the report',
      deliveries: [{ channel: 'browser', status: 'dispatched' }],
    };

    act(() => handler({ notification }));

    expect(screen.getByTestId('unread')).toHaveTextContent('3');
    expect(screen.getByTestId('tick')).toHaveTextContent('1');
    expect(showBrowserNotification).toHaveBeenCalledWith(notification, PREFERENCES);
    expect(showNativeNotification).toHaveBeenCalledWith(notification, PREFERENCES);
    expect(syncNativeReminderNotifications).not.toHaveBeenCalled();
  });

  it('ignores malformed socket payloads and lets pages sync the unread count', async () => {
    render(
      <NotificationProvider>
        <Probe />
      </NotificationProvider>,
    );
    await waitFor(() => expect(screen.getByTestId('unread')).toHaveTextContent('2'));
    await waitFor(() => expect(screen.getByTestId('zone')).toHaveTextContent('UTC'));
    const handler = mockSocket.on.mock.calls.find(([event]) => event === 'notification:new')[1];

    act(() => handler({}));
    expect(screen.getByTestId('tick')).toHaveTextContent('0');
    expect(showBrowserNotification).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'set nine' }));
    });
    expect(screen.getByTestId('unread')).toHaveTextContent('9');
  });
});
