import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { deleteEvent, listEvents, updateEvent } from '../api/events.js';
import { listNotes } from '../api/notes.js';
import { listTasks } from '../api/tasks.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import EmptyState from '../components/EmptyState.jsx';
import EventDialog from '../components/EventDialog.jsx';
import Logo from '../components/Logo.jsx';
import NotificationBell from '../components/NotificationBell.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import {
  CalendarIcon,
  ChevronLeftIcon,
  FileTextIcon,
  ChevronRightIcon,
  PlusIcon,
  UserIcon,
} from '../components/Icons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { localTimezone } from '../utils/notifications.js';
import {
  addMonths,
  agendaRangeIso,
  buildMonthGrid,
  dateKey,
  eventDateKey,
  formatDayLabel,
  parseDateKey,
  shiftEventToDate,
  weekRangeIso,
  yearRangeIso,
  formatEventDate,
  formatEventTime,
  monthLabel,
  monthRangeIso,
  startOfMonth,
  todayDateKey,
} from '../utils/calendar.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function sortByStart(a, b) {
  return new Date(a.startAt) - new Date(b.startAt) || a.id - b.id;
}

export default function Calendar() {
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const navigate = useNavigate();

  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [view, setView] = useState('month');
  const [selectedDate, setSelectedDate] = useState(() => todayDateKey());
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [dialog, setDialog] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [linkOptions, setLinkOptions] = useState({ tasks: [], notes: [], loaded: false });

  const range = useMemo(
    () =>
      view === 'agenda'
        ? agendaRangeIso()
        : view === 'week'
          ? weekRangeIso(selectedDate)
          : view === 'year'
            ? yearRangeIso(cursor.getFullYear())
            : monthRangeIso(cursor.getFullYear(), cursor.getMonth()),
    [view, cursor, selectedDate],
  );

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const data = await listEvents({ from: range.from, to: range.to, limit: 500 });
        if (!active) return;
        setEvents(data.events || []);
      } catch (loadError) {
        if (!active) return;
        setError(getErrorMessage(loadError, 'Could not load your calendar'));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [range, reloadToken]);

  useEffect(() => {
    const onQuickAddCreated = (event) => {
      if (event.detail?.type && event.detail.type !== 'event') return;
      setReloadToken((token) => token + 1);
    };
    window.addEventListener('memospace:quick-add-created', onQuickAddCreated);
    return () => window.removeEventListener('memospace:quick-add-created', onQuickAddCreated);
  }, []);

  const cells = useMemo(
    () => buildMonthGrid(cursor.getFullYear(), cursor.getMonth()),
    [cursor],
  );

  const eventsByDate = useMemo(() => {
    const map = {};
    for (const event of events) {
      const key = eventDateKey(event);
      if (!key) continue;
      if (!map[key]) map[key] = [];
      map[key].push(event);
    }
    for (const key of Object.keys(map)) map[key].sort(sortByStart);
    return map;
  }, [events]);

  const selectedEvents = eventsByDate[selectedDate] || [];
  const todayKey = todayDateKey();

  const agendaGroups = useMemo(() => {
    const map = new Map();
    for (const event of events) {
      const key = eventDateKey(event);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(event);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, items]) => ({ key, events: items.sort(sortByStart) }));
  }, [events]);

  async function ensureLinkOptions() {
    if (linkOptions.loaded) return;
    try {
      const [taskData, noteData] = await Promise.all([
        listTasks({ limit: 100, view: 'active' }),
        listNotes({ limit: 50 }),
      ]);
      setLinkOptions({
        tasks: taskData.tasks || [],
        notes: noteData.notes || [],
        loaded: true,
      });
    } catch {
      setLinkOptions((current) => ({ ...current, loaded: true }));
    }
  }

  async function openCreate(initialDate = selectedDate) {
    await ensureLinkOptions();
    setDialog({ key: `new-${Date.now()}`, event: null, initialDate });
  }

  async function openEdit(event) {
    await ensureLinkOptions();
    setDialog({ key: `edit-${event.id}`, event, initialDate: eventDateKey(event) || selectedDate });
  }

  function handleSaved() {
    setReloadToken((token) => token + 1);
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await deleteEvent(pendingDelete.id);
      toast.success('Event deleted');
      setPendingDelete(null);
      setReloadToken((token) => token + 1);
    } catch (deleteError) {
      toast.error(getErrorMessage(deleteError, 'Could not delete the event'));
    } finally {
      setDeleting(false);
    }
  }

  function goToMonth(offset) {
    const next = addMonths(cursor, offset);
    setCursor(next);
    const monthPrefix = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`;
    setSelectedDate(
      todayKey.startsWith(monthPrefix) ? todayKey : dateKey(next.getFullYear(), next.getMonth() + 1, 1),
    );
  }

  function goToday() {
    const now = new Date();
    setCursor(startOfMonth(now));
    setSelectedDate(todayDateKey());
  }

  function renderEventRow(event, showDate = false) {
    return (
      <div className="calendar-event-row" key={`agenda-${event.occurrenceId || event.id}`}>
        <button
          type="button"
          className={`calendar-event-row__main calendar-event-row__main--${event.color}`}
          onClick={() => openEdit(event)}
          aria-label={`Edit event ${event.title}`}
        >
          <span className={`calendar-event-dot calendar-event-dot--${event.color}`} aria-hidden="true" />
          <span className="calendar-event-row__info">
            <span className="calendar-event-row__title">{event.title}</span>
            <span className="calendar-event-row__meta">
              {showDate ? `${formatEventDate(event)} · ` : ''}
              {formatEventTime(event)}
              {event.location ? ` · ${event.location}` : ''}
            </span>
          </span>
        </button>
        {(event.task || event.note) && (
          <div className="calendar-event-row__links">
            {event.task && (
              <button
                type="button"
                className="calendar-event-link"
                onClick={() => navigate('/tasks')}
              >
                Task: {event.task.title}
              </button>
            )}
            {event.note && (
              <button
                type="button"
                className="calendar-event-link"
                onClick={() => navigate(`/notes/${event.note.id}`)}
              >
                Note: {event.note.title}
              </button>
            )}
          </div>
        )}
      </div>
    );
  }

  async function handleDropOnDate(targetKey, event) {
    if (!event) return;
    const payload = shiftEventToDate(event, targetKey);
    if (!payload) return;
    try {
      await updateEvent(event.id, payload);
      toast.success(`Moved ${event.title}`);
      setReloadToken((token) => token + 1);
    } catch (dropError) {
      toast.error(getErrorMessage(dropError, 'Could not reschedule the event'));
    }
  }

  const weekDays = useMemo(() => {
    const parsed = parseDateKey(selectedDate) || parseDateKey(todayKey);
    const base = new Date(parsed.year, parsed.month - 1, parsed.day);
    const start = new Date(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay());
    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      const key = dateKey(day.getFullYear(), day.getMonth() + 1, day.getDate());
      return { key, day: day.getDate() };
    });
  }, [selectedDate, todayKey]);

  const yearMonths = useMemo(() => {
    const year = cursor.getFullYear();
    return Array.from({ length: 12 }, (_, monthIndex) => {
      const count = events.filter((event) => {
        const key = eventDateKey(event);
        return key.startsWith(`${year}-${String(monthIndex + 1).padStart(2, '0')}`);
      }).length;
      return { monthIndex, label: new Intl.DateTimeFormat(undefined, { month: 'long' }).format(new Date(year, monthIndex, 1)), count };
    });
  }, [events, cursor]);

  return (
    <main id="main-content" className="shell shell--dashboard calendar-shell">
      <header className="app-header">
        <div className="app-header__top">
          <div className="app-header__brand">
            <button
              type="button"
              className="menu-button"
              aria-label="Back to notes"
              title="Back to notes"
              onClick={() => navigate('/')}
            >
              <FileTextIcon size={20} />
            </button>
            <Logo className="app-header__logo" size={32} onClick={() => navigate('/')} />
          </div>
          <div className="header-actions">
            <WorkspaceSwitcher variant="compact" />
            <button
              type="button"
              className="ghost calendar-nav-link"
              onClick={() => navigate('/')}
            >
              Notes
            </button>
            <button
              type="button"
              className="ghost calendar-nav-link"
              onClick={() => navigate('/tasks')}
            >
              Tasks
            </button>
            <button
              type="button"
              className="new-note-button"
              onClick={() => openCreate()}
            >
              <PlusIcon size={18} />
              <span>New event</span>
            </button>
            <NotificationBell count={unreadCount} />
            <button
              type="button"
              className="menu-button profile-menu__trigger"
              aria-label="Open profile and settings"
              title="Profile & settings"
              onClick={() => navigate('/profile')}
            >
              <UserIcon size={22} />
            </button>
          </div>
        </div>
      </header>

      <div className="page-heading calendar-heading">
        <h1>
          Your <em className="heading-accent">calendar</em>
        </h1>
        <p className="muted">Private to {user?.email}</p>
      </div>

      <section className="calendar-panel" aria-label="Calendar">
        <div className="calendar-toolbar">
          <div className="calendar-toolbar__nav">
            <button
              type="button"
              className="icon-button calendar-toolbar__arrow"
              aria-label="Previous month"
              title="Previous month"
              onClick={() => goToMonth(-1)}
            >
              <ChevronLeftIcon size={18} />
            </button>
            <button
              type="button"
              className="ghost calendar-toolbar__today"
              onClick={goToday}
            >
              Today
            </button>
            <button
              type="button"
              className="icon-button calendar-toolbar__arrow"
              aria-label="Next month"
              title="Next month"
              onClick={() => goToMonth(1)}
            >
              <ChevronRightIcon size={18} />
            </button>
            <h2 className="calendar-toolbar__label">{monthLabel(cursor)}</h2>
          </div>
          <div className="calendar-toolbar__views" role="group" aria-label="Calendar view">
            <button
              type="button"
              className={`ghost${view === 'month' ? ' is-active' : ''}`}
              aria-pressed={view === 'month'}
              onClick={() => setView('month')}
            >
              Month
            </button>
            <button
              type="button"
              className={`ghost${view === 'week' ? ' is-active' : ''}`}
              aria-pressed={view === 'week'}
              onClick={() => setView('week')}
            >
              Week
            </button>
            <button
              type="button"
              className={`ghost${view === 'year' ? ' is-active' : ''}`}
              aria-pressed={view === 'year'}
              onClick={() => setView('year')}
            >
              Year
            </button>
            <button
              type="button"
              className={`ghost${view === 'agenda' ? ' is-active' : ''}`}
              aria-pressed={view === 'agenda'}
              onClick={() => setView('agenda')}
            >
              Agenda
            </button>
          </div>
        </div>

        {error && (
          <div className="calendar-error" role="alert">
            <p>{error}</p>
            <button type="button" className="ghost" onClick={() => setReloadToken((token) => token + 1)}>
              Try again
            </button>
          </div>
        )}

        {loading ? (
          <div className="calendar-loading" role="status" aria-live="polite">
            Loading calendar…
          </div>
        ) : view === 'month' ? (
          <div className="calendar-month-layout">
            <div className="calendar-month" role="grid" aria-label={`${monthLabel(cursor)} month view`}>
              <div className="calendar-weekdays" role="row">
                {WEEKDAYS.map((weekday) => (
                  <span className="calendar-weekday" role="columnheader" key={weekday}>
                    {weekday}
                  </span>
                ))}
              </div>
              <div className="calendar-grid">
                {cells.map((cell) => {
                  const dayEvents = eventsByDate[cell.key] || [];
                  const isToday = cell.key === todayKey;
                  const isSelected = cell.key === selectedDate;
                  return (
                    <div
                      key={cell.key}
                      role="gridcell"
                      aria-selected={isSelected}
                      className={`calendar-day${cell.inMonth ? '' : ' calendar-day--outside'}${isToday ? ' calendar-day--today' : ''}${isSelected ? ' calendar-day--selected' : ''}`}
                    >
                      <button
                        type="button"
                        className="calendar-day__number"
                        aria-label={`${formatDayLabel(cell.key)}${dayEvents.length ? `, ${dayEvents.length} events` : ''}`}
                        aria-pressed={isSelected}
                        onClick={() => setSelectedDate(cell.key)}
                      >
                        {cell.day}
                      </button>
                      <div className="calendar-day__events">
                        {dayEvents.slice(0, 3).map((event) => (
                          <button
                            key={event.id}
                            type="button"
                            className={`calendar-event calendar-event--${event.color}`}
                            title={`${event.title} · ${formatEventTime(event)}`}
                            aria-label={`${event.title} · ${formatEventTime(event)}`}
                            onClick={() => openEdit(event)}
                          >
                            <span className="calendar-event__title">{event.title}</span>
                          </button>
                        ))}
                        {dayEvents.length > 3 && (
                          <button
                            type="button"
                            className="calendar-day__more"
                            onClick={() => setSelectedDate(cell.key)}
                          >
                            +{dayEvents.length - 3} more
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <aside className="calendar-day-agenda" aria-label={`Agenda for ${formatDayLabel(selectedDate)}`}>
              <div className="calendar-day-agenda__head">
                <div>
                  <p className="calendar-day-agenda__eyebrow">Day agenda</p>
                  <h3>{formatDayLabel(selectedDate)}</h3>
                </div>
                <button
                  type="button"
                  className="ghost calendar-day-agenda__add"
                  aria-label={`Add event on ${formatDayLabel(selectedDate)}`}
                  title="Add event"
                  onClick={() => openCreate(selectedDate)}
                >
                  <PlusIcon size={17} />
                </button>
              </div>
              {selectedEvents.length === 0 ? (
                <p className="muted calendar-day-agenda__empty">
                  Nothing scheduled. Pick another day or add an event.
                </p>
              ) : (
                <div className="calendar-day-agenda__list">
                  {selectedEvents.map((event) => renderEventRow(event))}
                </div>
              )}
            </aside>
          </div>
        ) : view === 'week' ? (
          <div className="calendar-week-view">
            <div className="calendar-week-grid">
              {weekDays.map((day) => {
                const dayEvents = eventsByDate[day.key] || [];
                return (
                  <div
                    key={day.key}
                    className={`calendar-week-day${day.key === selectedDate ? ' calendar-day--selected' : ''}${day.key === todayKey ? ' calendar-day--today' : ''}`}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      const draggedId = event.dataTransfer.getData('text/plain');
                      const dragged = events.find((item) => String(item.occurrenceId || item.id) === draggedId) || events.find((item) => String(item.id) === draggedId);
                      handleDropOnDate(day.key, dragged);
                    }}
                  >
                    <button type="button" className="calendar-week-day__head" onClick={() => setSelectedDate(day.key)}>{formatDayLabel(day.key)}</button>
                    <div className="calendar-week-day__events">
                      {dayEvents.map((event) => (
                        <button
                          key={event.occurrenceId || event.id}
                          type="button"
                          draggable
                          onDragStart={(dragEvent) => dragEvent.dataTransfer.setData('text/plain', String(event.occurrenceId || event.id))}
                          className={`calendar-event calendar-event--${event.color}`}
                          onClick={() => openEdit(event)}
                        >
                          <span className="calendar-event__title">{event.title}</span>
                          <span className="calendar-event__time">{formatEventTime(event)}</span>
                        </button>
                      ))}
                    </div>
                    <button type="button" className="ghost calendar-week-day__add" onClick={() => openCreate(day.key)}><PlusIcon size={14} /> Add</button>
                  </div>
                );
              })}
            </div>
            <aside className="calendar-day-agenda" aria-label={`Agenda for ${formatDayLabel(selectedDate)}`}>
              <h3>{formatDayLabel(selectedDate)}</h3>
              {selectedEvents.length === 0 ? <p className="muted">Nothing scheduled.</p> : selectedEvents.map((event) => renderEventRow(event))}
            </aside>
          </div>
        ) : view === 'year' ? (
          <div className="calendar-year-view">
            {yearMonths.map((month) => (
              <button
                key={month.monthIndex}
                type="button"
                className="calendar-year-month"
                onClick={() => { setCursor(new Date(cursor.getFullYear(), month.monthIndex, 1)); setView('month'); }}
              >
                <span>{month.label}</span>
                <strong>{month.count}</strong>
                <small>{month.count === 1 ? 'event' : 'events'}</small>
              </button>
            ))}
          </div>
        ) : agendaGroups.length === 0 ? (
          <EmptyState
            icon={<CalendarIcon size={26} />}
            title="No upcoming events"
            description="Your next 45 days are clear. Add something when you are ready."
          >
            <button type="button" onClick={() => openCreate()}>
              <PlusIcon size={17} />
              <span>New event</span>
            </button>
          </EmptyState>
        ) : (
          <div className="calendar-agenda">
            {agendaGroups.map((group) => (
              <section className="calendar-agenda__group" key={group.key} aria-label={formatDayLabel(group.key)}>
                <h3 className="calendar-agenda__date">
                  <span>{formatDayLabel(group.key)}</span>
                  {group.key === todayKey && <span className="calendar-agenda__today">Today</span>}
                </h3>
                <div className="calendar-agenda__list">
                  {group.events.map((event) => renderEventRow(event))}
                </div>
              </section>
            ))}
          </div>
        )}

        {!loading && view === 'agenda' && agendaGroups.length > 0 && (
          <div className="calendar-agenda__foot">
            <button type="button" className="ghost" onClick={() => openCreate()}>
              <PlusIcon size={17} />
              <span>New event</span>
            </button>
          </div>
        )}
      </section>

      {dialog && (
        <EventDialog
          key={dialog.key}
          open
          event={dialog.event}
          initialDate={dialog.initialDate}
          defaultTimezone={localTimezone()}
          tasks={linkOptions.tasks}
          notes={linkOptions.notes}
          onClose={() => setDialog(null)}
          onSaved={handleSaved}
          onDelete={(event) => {
            setDialog(null);
            setPendingDelete(event);
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete this event?"
        message={
          pendingDelete
            ? `"${pendingDelete.title}" will be removed from your calendar. This cannot be undone.`
            : ''
        }
        confirmLabel={deleting ? 'Deleting…' : 'Delete event'}
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={confirmDelete}
      />
    </main>
  );
}
