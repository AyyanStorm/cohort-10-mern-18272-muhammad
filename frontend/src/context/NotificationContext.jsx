import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import {
  getNotificationPreferences,
  getUnreadNotificationCount,
} from '../api/notifications.js';
import { useAuth } from './AuthContext.jsx';
import { useSocket } from './SocketContext.jsx';
import { showBrowserNotification } from '../utils/notifications.js';

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [unreadCount, setUnreadCount] = useState(0);
  const [preferences, setPreferencesState] = useState(null);
  const [notificationTick, setNotificationTick] = useState(0);
  const preferencesRef = useRef(null);

  const setPreferences = useCallback((next) => {
    preferencesRef.current = next;
    setPreferencesState(next);
  }, []);

  const refreshUnread = useCallback(async () => {
    if (!user) {
      setUnreadCount(0);
      return 0;
    }
    try {
      const data = await getUnreadNotificationCount();
      const count = Number(data?.unreadCount ?? 0);
      setUnreadCount(count);
      return count;
    } catch {
      return 0;
    }
  }, [user]);

  const refreshPreferences = useCallback(async () => {
    if (!user) {
      setPreferences(null);
      return null;
    }
    try {
      const prefs = await getNotificationPreferences();
      setPreferences(prefs);
      return prefs;
    } catch {
      return null;
    }
  }, [user, setPreferences]);

  const syncUnreadCount = useCallback((count) => {
    const next = Number(count);
    if (Number.isFinite(next) && next >= 0) setUnreadCount(next);
  }, []);

  useEffect(() => {
    if (!user) {
      /* eslint-disable react-hooks/set-state-in-effect */
      setUnreadCount(0);
      setPreferences(null);
      /* eslint-enable react-hooks/set-state-in-effect */
      return;
    }
    refreshUnread();
    refreshPreferences();
  }, [user, refreshUnread, refreshPreferences, setPreferences]);

  useEffect(() => {
    if (!socket || !user) return undefined;
    const onNotification = (payload) => {
      const notification = payload?.notification;
      if (!notification) return;
      setUnreadCount((count) => count + 1);
      setNotificationTick((tick) => tick + 1);
      showBrowserNotification(notification, preferencesRef.current);
    };
    socket.on('notification:new', onNotification);
    return () => {
      socket.off('notification:new', onNotification);
    };
  }, [socket, user]);

  const value = useMemo(
    () => ({
      unreadCount,
      preferences,
      notificationTick,
      setPreferences,
      syncUnreadCount,
      refreshUnread,
      refreshPreferences,
    }),
    [
      unreadCount,
      preferences,
      notificationTick,
      setPreferences,
      syncUnreadCount,
      refreshUnread,
      refreshPreferences,
    ],
  );

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
}

const fallback = {
  unreadCount: 0,
  preferences: null,
  notificationTick: 0,
  setPreferences: () => {},
  syncUnreadCount: () => {},
  refreshUnread: async () => 0,
  refreshPreferences: async () => null,
};

export function useNotifications() {
  const context = useContext(NotificationContext);
  return context ?? fallback;
}

export default NotificationContext;
