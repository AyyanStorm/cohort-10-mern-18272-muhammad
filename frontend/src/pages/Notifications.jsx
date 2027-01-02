import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';

import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  snoozeNotification,
  updateNotificationPreferences,
} from '../api/notifications.js';
import { deleteReminder, listReminders, updateReminder } from '../api/reminders.js';
import { listTasks } from '../api/tasks.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import EmptyState from '../components/EmptyState.jsx';
import {
  BellIcon,
  CalendarIcon,
  CheckSquareIcon,
  ClockIcon,
  FileTextIcon,
  PencilIcon,
  PlusIcon,
  RepeatIcon,
  TrashIcon,
} from '../components/Icons.jsx';
import ReminderDialog from '../components/ReminderDialog.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { isNativeShell } from '../utils/nativePlatform.js';
import {
  notifyReminderScheduleChanged,
  requestNativeNotificationPermission,
} from '../utils/nativeNotifications.js';
import {
  browserNotificationSupport,
  formatInTimeZone,
  listTimeZonesForDatalist,
  localTimezone,
  requestBrowserNotificationPermission,
} from '../utils/notifications.js';

const TYPE_LABELS = {
  reminder: 'Reminder',
  task_due: 'Due today',
  task_upcoming: 'Upcoming',
  task_overdue: 'Overdue',
  daily_summary: 'Daily summary',
  weekly_summary: 'Weekly summary',
};

const REPEAT_LABELS = {
  none: 'One-time',
  daily: 'Repeats daily',
  weekly: 'Repeats weekly',
  monthly: 'Repeats monthly',
  weekdays: 'Repeats weekdays',
};

const CHANNEL_LABELS = {
  in_app: 'In-app',
  browser: 'Browser',
  email: 'Email',
};

const SNOOZE_OPTIONS = [
  { minutes: 10, label: 'Snooze 10 minutes' },
  { minutes: 60, label: 'Snooze 1 hour' },
  { minutes: 240, label: 'Snooze 4 hours' },
  { minutes: 1440, label: 'Snooze 1 day' },
];

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

function typeIcon(type) {
  if (type === 'task_due' || type === 'task_overdue') return <CheckSquareIcon size={18} />;
  if (type === 'task_upcoming') return <CalendarIcon size={18} />;
  if (type === 'daily_summary' || type === 'weekly_summary') {
    return <FileTextIcon size={18} />;
  }
  return <BellIcon size={18} />;
}

function deliveryNotes(deliveries = []) {
  const notes = [];
  for (const delivery of deliveries) {
    if (delivery.status === 'blocked_unverified') {
      notes.push('Email delivery is blocked until the sender domain is verified.');
    } else if (delivery.status === 'quiet_hours') {
      notes.push(`${CHANNEL_LABELS[delivery.channel] || delivery.channel} held for quiet hours.`);
    } else if (delivery.status === 'failed') {
      notes.push(`${CHANNEL_LABELS[delivery.channel] || delivery.channel} delivery failed.`);
    }
  }
  return [...new Set(notes)];
}

function draftFromPreferences(prefs) {
  return {
    inAppEnabled: prefs?.inAppEnabled ?? true,
    browserEnabled: prefs?.browserEnabled ?? false,
    emailEnabled: prefs?.emailEnabled ?? false,
    pushEnabled: prefs?.pushEnabled ?? false,
    quietHoursEnabled: prefs?.quietHoursEnabled ?? false,
    quietHoursStart: prefs?.quietHoursStart ?? '22:00',
    quietHoursEnd: prefs?.quietHoursEnd ?? '07:00',
    timezone: prefs?.timezone ?? localTimezone(),
    taskDueRemindersEnabled: prefs?.taskDueRemindersEnabled ?? false,
    dailySummaryEnabled: prefs?.dailySummaryEnabled ?? false,
    weeklySummaryEnabled: prefs?.weeklySummaryEnabled ?? false,
    summaryTime: prefs?.summaryTime ?? '08:00',
  };
}

export default function Notifications() {
  const { user } = useAuth();
  const {
    unreadCount,
    preferences,
    notificationTick,
    setPreferences,
    syncUnreadCount,
    refreshPreferences,
  } = useNotifications();

  const [tab, setTab] = useState('inbox');
  const [filter, setFilter] = useState('all');
  const [notifications, setNotifications] = useState([]);
  const [inboxLoading, setInboxLoading] = useState(true);
  const [inboxError, setInboxError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  const [reminders, setReminders] = useState([]);
  const [reminderStatus, setReminderStatus] = useState('active');
  const [remindersLoading, setRemindersLoading] = useState(false);
  const [remindersError, setRemindersError] = useState('');
  const [tasks, setTasks] = useState([]);
  const [reminderBusyId, setReminderBusyId] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingReminder, setEditingReminder] = useState(null);
  const [deletingReminder, setDeletingReminder] = useState(null);

  const [draft, setDraft] = useState(() => draftFromPreferences(null));
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsError, setPrefsError] = useState('');
  const [browserPermission, setBrowserPermission] = useState(() =>
    browserNotificationSupport(),
  );

  const timeZoneOptions = useMemo(() => listTimeZonesForDatalist(), []);
  const timezone = preferences?.timezone || 'UTC';
  const nativeApp = isNativeShell();

  useEffect(() => {
    if (!preferences) refreshPreferences();
  }, [preferences, refreshPreferences]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (preferences) setDraft(draftFromPreferences(preferences));
  }, [preferences]);

  const loadInbox = useCallback(
    async (nextFilter) => {
      setInboxLoading(true);
      setInboxError('');
      try {
        const data = await listNotifications({ filter: nextFilter, limit: 100 });
        setNotifications(data?.notifications ?? []);
        syncUnreadCount(data?.unreadCount ?? 0);
      } catch (err) {
        setInboxError(getErrorMessage(err, 'Could not load notifications'));
      } finally {
        setInboxLoading(false);
      }
    },
    [syncUnreadCount],
  );

  useEffect(() => {
    if (tab !== 'inbox') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadInbox(filter);
  }, [tab, filter, notificationTick, loadInbox]);

  const loadReminders = useCallback(async (nextStatus) => {
    setRemindersLoading(true);
    setRemindersError('');
    try {
      const data = await listReminders({ status: nextStatus });
      setReminders(data?.reminders ?? []);
    } catch (err) {
      setRemindersError(getErrorMessage(err, 'Could not load reminders'));
    } finally {
      setRemindersLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab !== 'reminders') return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadReminders(reminderStatus);
  }, [tab, reminderStatus, loadReminders]);

  useEffect(() => {
    if (tab !== 'reminders') return undefined;
    let active = true;
    listTasks({ view: 'active', limit: 500 })
      .then((data) => {
        if (active) setTasks(data?.tasks ?? []);
      })
      .catch(() => {
        if (active) setTasks([]);
      });
    return () => {
      active = false;
    };
  }, [tab]);

  async function handleMarkRead(id) {
    setBusyId(id);
    try {
      const data = await markNotificationRead(id);
      setNotifications((current) => {
        if (filter === 'unread') return current.filter((item) => item.id !== id);
        return current.map((item) => (item.id === id ? data.notification : item));
      });
      syncUnreadCount(data.unreadCount ?? Math.max(0, unreadCount - 1));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not mark that notification as read'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleMarkAllRead() {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      const data = await markAllNotificationsRead();
      setNotifications((current) => {
        if (filter === 'unread') return [];
        return current.map((item) => ({ ...item, read: true }));
      });
      syncUnreadCount(data.unreadCount ?? 0);
      toast.success('All notifications marked as read');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not mark notifications as read'));
    } finally {
      setMarkingAll(false);
    }
  }

  async function handleSnooze(id, minutes) {
    if (!minutes) return;
    setBusyId(id);
    try {
      const data = await snoozeNotification(id, { minutes: Number(minutes) });
      setNotifications((current) => {
        if (filter === 'unread') return current.filter((item) => item.id !== id);
        return current.map((item) => (item.id === id ? data.notification : item));
      });
      syncUnreadCount(data.unreadCount ?? Math.max(0, unreadCount - 1));
      toast.success('Reminder snoozed');
      notifyReminderScheduleChanged();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not snooze that reminder'));
    } finally {
      setBusyId(null);
    }
  }

  function openCreateReminder() {
    setEditingReminder(null);
    setDialogOpen(true);
  }

  function openEditReminder(reminder) {
    setEditingReminder(reminder);
    setDialogOpen(true);
  }

  async function handleReminderSaved() {
    await loadReminders(reminderStatus);
    notifyReminderScheduleChanged();
  }

  async function handleToggleReminder(reminder) {
    setReminderBusyId(reminder.id);
    try {
      await updateReminder(reminder.id, { is_active: !reminder.active });
      toast.success(reminder.active ? 'Reminder paused' : 'Reminder resumed');
      await loadReminders(reminderStatus);
      notifyReminderScheduleChanged();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update that reminder'));
    } finally {
      setReminderBusyId(null);
    }
  }

  async function handleDeleteReminder() {
    if (!deletingReminder) return;
    setReminderBusyId(deletingReminder.id);
    try {
      await deleteReminder(deletingReminder.id);
      toast.success('Reminder deleted');
      setDeletingReminder(null);
      await loadReminders(reminderStatus);
      notifyReminderScheduleChanged();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete that reminder'));
    } finally {
      setReminderBusyId(null);
    }
  }

  function updateDraft(field, value) {
    setDraft((current) => ({ ...current, [field]: value }));
  }

  async function handleBrowserToggle(checked) {
    if (!checked) {
      updateDraft('browserEnabled', false);
      return;
    }
    const permission = await requestBrowserNotificationPermission();
    setBrowserPermission(browserNotificationSupport());
    if (permission !== 'granted') {
      updateDraft('browserEnabled', false);
      toast.error('Browser notifications need permission in your browser.');
      return;
    }
    updateDraft('browserEnabled', true);
  }

  async function handlePhoneToggle(checked) {
    if (!checked) {
      updateDraft('pushEnabled', false);
      return;
    }
    const permission = await requestNativeNotificationPermission();
    if (permission !== 'granted') {
      updateDraft('pushEnabled', false);
      toast.error('Allow notifications for MemoSpace in Android settings to use phone notifications.');
      return;
    }
    updateDraft('pushEnabled', true);
  }

  async function handleSavePreferences(event) {
    event.preventDefault();
    setPrefsError('');

    if (!TIME_PATTERN.test(draft.quietHoursStart) || !TIME_PATTERN.test(draft.quietHoursEnd)) {
      setPrefsError('Enter quiet hours as HH:MM.');
      return;
    }
    if (!TIME_PATTERN.test(draft.summaryTime)) {
      setPrefsError('Enter the summary time as HH:MM.');
      return;
    }
    if (!draft.timezone.trim()) {
      setPrefsError('Enter a timezone.');
      return;
    }

    let browserEnabled = draft.browserEnabled;
    if (browserEnabled) {
      if (browserNotificationSupport() === 'unsupported') {
        setPrefsError('Browser notifications are not supported in this browser.');
        return;
      }
      if (browserNotificationSupport() !== 'granted') {
        const permission = await requestBrowserNotificationPermission();
        setBrowserPermission(browserNotificationSupport());
        if (permission !== 'granted') {
          setPrefsError('Allow browser notifications in your browser to keep that channel on.');
          updateDraft('browserEnabled', false);
          return;
        }
      }
    }

    let pushEnabled = draft.pushEnabled;
    if (nativeApp && pushEnabled) {
      const permission = await requestNativeNotificationPermission();
      if (permission !== 'granted') {
        setPrefsError('Allow notifications for MemoSpace in Android settings to keep phone notifications on.');
        updateDraft('pushEnabled', false);
        return;
      }
    }

    setSavingPrefs(true);
    try {
      const updated = await updateNotificationPreferences({
        inAppEnabled: draft.inAppEnabled,
        browserEnabled,
        emailEnabled: draft.emailEnabled,
        pushEnabled,
        quietHoursEnabled: draft.quietHoursEnabled,
        quietHoursStart: draft.quietHoursStart,
        quietHoursEnd: draft.quietHoursEnd,
        timezone: draft.timezone.trim(),
        taskDueRemindersEnabled: draft.taskDueRemindersEnabled,
        dailySummaryEnabled: draft.dailySummaryEnabled,
        weeklySummaryEnabled: draft.weeklySummaryEnabled,
        summaryTime: draft.summaryTime,
      });
      setPreferences(updated);
      setDraft(draftFromPreferences(updated));
      toast.success('Notification preferences saved');
    } catch (err) {
      setPrefsError(getErrorMessage(err, 'Could not save notification preferences'));
    } finally {
      setSavingPrefs(false);
    }
  }

  const browserHint =
    browserPermission === 'unsupported'
      ? 'Not supported in this browser.'
      : browserPermission === 'denied'
        ? 'Blocked by browser settings. Allow notifications for this site to use it.'
        : browserPermission === 'granted'
          ? 'Uses browser notifications when a reminder fires.'
          : "We'll ask for browser permission when you turn this on.";

  const emailAvailable = Boolean(preferences?.capabilities?.emailDeliveryAvailable);

  return (
    <main id="main-content" className="shell shell--dashboard notifications-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Notification center</p>
          <h1>
            Notifications <em className="heading-accent">&amp; reminders</em>
          </h1>
        </div>
        <div className="profile-header-actions">
          <WorkspaceSwitcher variant="compact" />
          <Link className="ghost button-link" to="/">
            Back to notes
          </Link>
          <Link className="ghost button-link" to="/tasks">
            Tasks
          </Link>
        </div>
      </header>

      <div className="notifications-tabs" role="tablist" aria-label="Notifications sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'inbox'}
          className={`notifications-tab${tab === 'inbox' ? ' notifications-tab--active' : ''}`}
          onClick={() => setTab('inbox')}
        >
          Inbox
          {unreadCount > 0 && (
            <span className="notifications-tab__badge" aria-label={`${unreadCount} unread`}>
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'reminders'}
          className={`notifications-tab${tab === 'reminders' ? ' notifications-tab--active' : ''}`}
          onClick={() => setTab('reminders')}
        >
          Reminders
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'preferences'}
          className={`notifications-tab${tab === 'preferences' ? ' notifications-tab--active' : ''}`}
          onClick={() => setTab('preferences')}
        >
          Preferences
        </button>
      </div>

      {tab === 'inbox' && (
        <section className="notifications-panel" aria-label="Notification inbox">
          <div className="notifications-toolbar">
            <div className="notifications-filter" role="group" aria-label="Filter notifications">
              {['all', 'unread', 'read'].map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`notifications-filter__button${filter === value ? ' notifications-filter__button--active' : ''}`}
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {value === 'all' ? 'All' : value === 'unread' ? 'Unread' : 'Read'}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="ghost"
              onClick={handleMarkAllRead}
              disabled={markingAll || unreadCount === 0}
            >
              {markingAll ? 'Marking…' : 'Mark all read'}
            </button>
          </div>

          {inboxError && (
            <p className="alert" role="alert">
              {inboxError}
            </p>
          )}

          {inboxLoading && notifications.length === 0 && (
            <p className="muted notifications-loading" role="status">
              Loading notifications…
            </p>
          )}

          {!inboxLoading && !inboxError && notifications.length === 0 && (
            <EmptyState
              icon={<BellIcon size={26} />}
              title={filter === 'all' ? 'No notifications yet' : `No ${filter} notifications`}
              description="Reminders, due task alerts and summaries will show up here."
            >
              <button type="button" onClick={openCreateReminder}>
                Create a reminder
              </button>
            </EmptyState>
          )}

          {notifications.length > 0 && (
            <div className="notification-list">
              {notifications.map((notification) => {
                const notes = deliveryNotes(notification.deliveries);
                const busy = busyId === notification.id;
                return (
                  <article
                    key={notification.id}
                    className={`notification-item${notification.read ? '' : ' notification-item--unread'}`}
                    data-testid="notification-item"
                  >
                    <div className="notification-item__top">
                      <span className="notification-item__icon" aria-hidden="true">
                        {typeIcon(notification.type)}
                      </span>
                      <div className="notification-item__main">
                        <div className="notification-item__head">
                          <h2>{notification.title}</h2>
                          {!notification.read && (
                            <span className="notification-item__dot" aria-label="Unread" />
                          )}
                        </div>
                        {notification.body && (
                          <p className="notification-item__body">{notification.body}</p>
                        )}
                        <div className="notification-item__meta">
                          <span
                            className={`notification-type notification-type--${notification.type}`}
                          >
                            {TYPE_LABELS[notification.type] || notification.type}
                          </span>
                          <span>{formatInTimeZone(notification.createdAt, timezone)}</span>
                          {notification.taskId && (
                            <Link to="/tasks" className="notification-item__link">
                              Open tasks
                            </Link>
                          )}
                          {notification.snoozedUntil && (
                            <span>
                              Snoozed until{' '}
                              {formatInTimeZone(notification.snoozedUntil, timezone)}
                            </span>
                          )}
                        </div>
                        {notes.length > 0 && (
                          <div className="notification-item__notes">
                            {notes.map((note) => (
                              <p key={note}>{note}</p>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="notification-item__actions">
                      {!notification.read && (
                        <button
                          type="button"
                          className="ghost"
                          onClick={() => handleMarkRead(notification.id)}
                          disabled={busy}
                        >
                          Mark read
                        </button>
                      )}
                      <label className="visually-hidden" htmlFor={`snooze-${notification.id}`}>
                        Snooze {notification.title}
                      </label>
                      <select
                        id={`snooze-${notification.id}`}
                        className="notification-snooze"
                        value=""
                        onChange={(event) => {
                          if (event.target.value) {
                            handleSnooze(notification.id, event.target.value);
                          }
                        }}
                        disabled={busy}
                      >
                        <option value="">Snooze…</option>
                        {SNOOZE_OPTIONS.map((option) => (
                          <option key={option.minutes} value={option.minutes}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'reminders' && (
        <section className="notifications-panel" aria-label="Reminders">
          <div className="notifications-toolbar">
            <div className="notifications-filter" role="group" aria-label="Reminder status">
              <button
                type="button"
                className={`notifications-filter__button${reminderStatus === 'active' ? ' notifications-filter__button--active' : ''}`}
                aria-pressed={reminderStatus === 'active'}
                onClick={() => setReminderStatus('active')}
              >
                Upcoming
              </button>
              <button
                type="button"
                className={`notifications-filter__button${reminderStatus === 'inactive' ? ' notifications-filter__button--active' : ''}`}
                aria-pressed={reminderStatus === 'inactive'}
                onClick={() => setReminderStatus('inactive')}
              >
                Paused
              </button>
            </div>
            <button type="button" className="new-note-button" onClick={openCreateReminder}>
              <PlusIcon size={18} />
              <span>New reminder</span>
            </button>
          </div>

          {remindersError && (
            <p className="alert" role="alert">
              {remindersError}
            </p>
          )}

          {remindersLoading && reminders.length === 0 && (
            <p className="muted notifications-loading" role="status">
              Loading reminders…
            </p>
          )}

          {!remindersLoading && !remindersError && reminders.length === 0 && (
            <EmptyState
              icon={<ClockIcon size={26} />}
              title={reminderStatus === 'active' ? 'No reminders yet' : 'No paused reminders'}
              description={
                reminderStatus === 'active'
                  ? 'Schedule a one-time or repeating reminder for a task or anything else.'
                  : 'Paused reminders keep their schedule and can be resumed anytime.'
              }
            >
              {reminderStatus === 'active' && (
                <button type="button" onClick={openCreateReminder}>
                  Create a reminder
                </button>
              )}
            </EmptyState>
          )}

          {reminders.length > 0 && (
            <div className="reminder-list">
              {reminders.map((reminder) => {
                const busy = reminderBusyId === reminder.id;
                return (
                  <article key={reminder.id} className="reminder-item">
                    <div className="reminder-item__main">
                      <div className="reminder-item__head">
                        <h2>{reminder.title}</h2>
                        <span
                          className={`reminder-status${reminder.active ? ' reminder-status--active' : ' reminder-status--paused'}`}
                        >
                          {reminder.active ? 'Active' : 'Paused'}
                        </span>
                      </div>
                      {reminder.message && (
                        <p className="reminder-item__message">{reminder.message}</p>
                      )}
                      <div className="reminder-item__meta">
                        <span>
                          <CalendarIcon size={15} />
                          {formatInTimeZone(reminder.remindAt, reminder.timezone)} ({reminder.timezone})
                        </span>
                        <span>
                          <RepeatIcon size={15} />
                          {REPEAT_LABELS[reminder.repeatRule] || reminder.repeatRule}
                          {reminder.repeatUntil ? ` until ${reminder.repeatUntil}` : ''}
                        </span>
                        {reminder.task && (
                          <Link to="/tasks" className="reminder-task-link">
                            <CheckSquareIcon size={15} />
                            {reminder.task.title || 'Linked task'}
                          </Link>
                        )}
                      </div>
                      <div className="reminder-item__channels">
                        {(reminder.channels || []).map((channel) => (
                          <span key={channel} className="reminder-chip">
                            {CHANNEL_LABELS[channel] || channel}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="reminder-item__actions">
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => openEditReminder(reminder)}
                        disabled={busy}
                      >
                        <PencilIcon size={15} />
                        Edit
                      </button>
                      <button
                        type="button"
                        className="ghost"
                        onClick={() => handleToggleReminder(reminder)}
                        disabled={busy}
                      >
                        <ClockIcon size={15} />
                        {reminder.active ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        className="ghost reminder-item__delete"
                        onClick={() => setDeletingReminder(reminder)}
                        disabled={busy}
                      >
                        <TrashIcon size={15} />
                        Delete
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'preferences' && (
        <section className="notifications-panel" aria-label="Notification preferences">
          <form className="notification-prefs" onSubmit={handleSavePreferences} noValidate>
            <div className="notification-prefs__section">
              <h2>Delivery channels</h2>
              <p className="muted">
                Choose how reminders and task alerts reach you. The notification center keeps your
                history either way.
              </p>
              <div className="notification-prefs__options">
                <label className="notification-option">
                  <input
                    type="checkbox"
                    checked={draft.inAppEnabled}
                    onChange={(event) => updateDraft('inAppEnabled', event.target.checked)}
                  />
                  <span>
                    <strong>In-app notifications</strong>
                    <span className="muted">Show alerts in the notification center.</span>
                  </span>
                </label>
                <label className="notification-option">
                  <input
                    type="checkbox"
                    checked={draft.browserEnabled}
                    onChange={(event) => handleBrowserToggle(event.target.checked)}
                    disabled={browserPermission === 'unsupported'}
                  />
                  <span>
                    <strong>Browser notifications</strong>
                    <span className="muted">{browserHint}</span>
                  </span>
                </label>
                <label className="notification-option">
                  <input
                    type="checkbox"
                    checked={draft.emailEnabled}
                    onChange={(event) => updateDraft('emailEnabled', event.target.checked)}
                  />
                  <span>
                    <strong>Email notifications</strong>
                    <span className="muted">
                      {emailAvailable
                        ? `Reminders are emailed to ${user?.email || 'your address'}.`
                        : 'Blocked until the sender domain is verified; your choice is saved and activates automatically.'}
                    </span>
                  </span>
                </label>
                <label
                  className={`notification-option${nativeApp ? '' : ' notification-option--disabled'}`}
                >
                  <input
                    type="checkbox"
                    checked={Boolean(draft.pushEnabled)}
                    onChange={(event) => handlePhoneToggle(event.target.checked)}
                    disabled={!nativeApp}
                  />
                  <span>
                    <strong>Phone notifications</strong>
                    <span className="muted">
                      {nativeApp
                        ? 'Show reminders and alerts in your phone notification tray.'
                        : 'Available in the MemoSpace Android app.'}
                    </span>
                  </span>
                </label>
              </div>
            </div>

            <div className="notification-prefs__section">
              <h2>Timezone &amp; quiet hours</h2>
              <p className="muted">
                Quiet hours hold browser popups and emails; alerts still appear in the notification
                center when you return.
              </p>
              <div className="notification-prefs__row">
                <div className="notification-prefs__field">
                  <label htmlFor="prefs-timezone">Timezone (IANA)</label>
                  <input
                    id="prefs-timezone"
                    name="timezone"
                    list="notification-prefs-timezones"
                    value={draft.timezone}
                    onChange={(event) => updateDraft('timezone', event.target.value)}
                    placeholder="UTC"
                    autoComplete="off"
                  />
                  <datalist id="notification-prefs-timezones">
                    {timeZoneOptions.map((zone) => (
                      <option key={zone} value={zone} />
                    ))}
                  </datalist>
                </div>
                <div className="notification-prefs__field notification-prefs__field--inline">
                  <label className="notification-toggle">
                    <input
                      type="checkbox"
                      checked={draft.quietHoursEnabled}
                      onChange={(event) => updateDraft('quietHoursEnabled', event.target.checked)}
                    />
                    <span>Enable quiet hours</span>
                  </label>
                </div>
              </div>
              <div className="notification-prefs__row">
                <div className="notification-prefs__field">
                  <label htmlFor="quiet-start">From</label>
                  <input
                    id="quiet-start"
                    type="time"
                    value={draft.quietHoursStart}
                    onChange={(event) => updateDraft('quietHoursStart', event.target.value)}
                    disabled={!draft.quietHoursEnabled}
                  />
                </div>
                <div className="notification-prefs__field">
                  <label htmlFor="quiet-end">To</label>
                  <input
                    id="quiet-end"
                    type="time"
                    value={draft.quietHoursEnd}
                    onChange={(event) => updateDraft('quietHoursEnd', event.target.value)}
                    disabled={!draft.quietHoursEnabled}
                  />
                </div>
              </div>
            </div>

            <div className="notification-prefs__section">
              <h2>Task alerts &amp; summaries</h2>
              <p className="muted">
                Automatic alerts are opt-in and follow your timezone, quiet hours and enabled
                channels.
              </p>
              <div className="notification-prefs__options">
                <label className="notification-option">
                  <input
                    type="checkbox"
                    checked={draft.taskDueRemindersEnabled}
                    onChange={(event) =>
                      updateDraft('taskDueRemindersEnabled', event.target.checked)
                    }
                  />
                  <span>
                    <strong>Due &amp; overdue task alerts</strong>
                    <span className="muted">
                      Tomorrow, today and overdue notices, at most one per task per day.
                    </span>
                  </span>
                </label>
                <label className="notification-option">
                  <input
                    type="checkbox"
                    checked={draft.dailySummaryEnabled}
                    onChange={(event) => updateDraft('dailySummaryEnabled', event.target.checked)}
                  />
                  <span>
                    <strong>Daily task summary</strong>
                    <span className="muted">One summary each day after your summary time.</span>
                  </span>
                </label>
                <label className="notification-option">
                  <input
                    type="checkbox"
                    checked={draft.weeklySummaryEnabled}
                    onChange={(event) => updateDraft('weeklySummaryEnabled', event.target.checked)}
                  />
                  <span>
                    <strong>Weekly task summary</strong>
                    <span className="muted">
                      One summary each ISO week after your summary time.
                    </span>
                  </span>
                </label>
              </div>
              <div className="notification-prefs__row">
                <div className="notification-prefs__field">
                  <label htmlFor="summary-time">Summary time</label>
                  <input
                    id="summary-time"
                    type="time"
                    value={draft.summaryTime}
                    onChange={(event) => updateDraft('summaryTime', event.target.value)}
                  />
                </div>
              </div>
            </div>

            {prefsError && (
              <p className="alert" role="alert">
                {prefsError}
              </p>
            )}

            <div className="notification-prefs__actions">
              <button type="submit" disabled={savingPrefs}>
                {savingPrefs ? 'Saving…' : 'Save preferences'}
              </button>
            </div>
          </form>
        </section>
      )}

      {dialogOpen && (
        <ReminderDialog
          open
          onClose={() => setDialogOpen(false)}
          reminder={editingReminder}
          tasks={tasks}
          defaultTimezone={timezone}
          emailDeliveryAvailable={emailAvailable}
          onSaved={handleReminderSaved}
        />
      )}

      <ConfirmDialog
        open={Boolean(deletingReminder)}
        title="Delete reminder?"
        message={
          deletingReminder
            ? `"${deletingReminder.title}" will stop and be removed. Past notifications stay in your inbox.`
            : ''
        }
        confirmLabel="Delete reminder"
        onConfirm={handleDeleteReminder}
        onCancel={() => setDeletingReminder(null)}
      />
    </main>
  );
}
