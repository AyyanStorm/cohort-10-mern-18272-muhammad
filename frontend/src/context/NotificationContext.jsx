import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

import {
  getNotificationPreferences,
  getUnreadNotificationCount,
  updateNotificationPreferences,
} from '../api/notifications.js';
import { useAuth } from './AuthContext.jsx';
import { useSocket } from './SocketContext.jsx';
import { isNativeShell } from '../utils/nativePlatform.js';
import {
  bootstrapNativeNotifications,
  REMINDERS_CHANGED_EVENT,
  showNativeNotification,
  syncNativeReminderNotifications,
} from '../utils/nativeNotifications.js';
import { showBrowserNotification } from '../utils/notifications.js';

const NotificationContext = createContext(null);

export function NotificationProvider({ children }) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [unreadCount, setUnreadCount] = useState(0);
  const [preferences, setPreferencesState] = useState(null);
  const [notificationTick, setNotificationTick] = useState(0);
  const preferencesRef = useRef(null);
  const nativeBootstrappedFor = useRef(null);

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
    if (!user) {
      nativeBootstrappedFor.current = null;
      return undefined;
    }
    if (!preferences || !isNativeShell()) return undefined;
    if (nativeBootstrappedFor.current === user.id) return undefined;
    nativeBootstrappedFor.current = user.id;

    let active = true;
    (async () => {
      const boot = await bootstrapNativeNotifications({ preferences });
      if (!active) return;
      let effective = preferences;
      if (boot.enable && !preferences.pushEnabled) {
        try {
          effective = await updateNotificationPreferences({ pushEnabled: true });
          if (!active) return;
          setPreferences(effective);
        } catch {
          effective = preferences;
        }
      }
      await syncNativeReminderNotifications({
        enabled: Boolean(effective?.pushEnabled),
        preferences: effective,
      });
    })();

    return () => {
      active = false;
    };
  }, [user, preferences, setPreferences]);

  useEffect(() => {
    if (!user || !preferences || !isNativeShell()) {
      if (!user && isNativeShell()) {
        syncNativeReminderNotifications({ enabled: false });
      }
      return undefined;
    }

    const sync = () => {
      const current = preferencesRef.current || preferences;
      syncNativeReminderNotifications({
        enabled: Boolean(current?.pushEnabled),
        preferences: current,
      });
    };
    sync();

    const onChanged = () => sync();
    const onVisibility = () => {
      if (!document.hidden) sync();
    };
    window.addEventListener(REMINDERS_CHANGED_EVENT, onChanged);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener(REMINDERS_CHANGED_EVENT, onChanged);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, preferences]);

  useEffect(() => {
    if (!socket || !user) return undefined;
    const onNotification = (payload) => {
      const notification = payload?.notification;
      if (!notification) return;
      setUnreadCount((count) => count + 1);
      setNotificationTick((tick) => tick + 1);
      showBrowserNotification(notification, preferencesRef.current);
      showNativeNotification(notification, preferencesRef.current);
      if (notification.type === 'reminder' && isNativeShell()) {
        syncNativeReminderNotifications({
          enabled: Boolean(preferencesRef.current?.pushEnabled),
          preferences: preferencesRef.current,
        });
      }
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
