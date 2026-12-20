import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';

import Modal from './Modal.jsx';
import { CloseIcon } from './Icons.jsx';
import { createEvent, updateEvent } from '../api/events.js';
import { getErrorMessage } from '../utils/errors.js';
import { localTimezone, listTimeZonesForDatalist } from '../utils/notifications.js';
import {
  EVENT_COLOR_OPTIONS,
  eventFormToPayload,
  formFromEvent,
  todayDateKey,
} from '../utils/calendar.js';

export default function EventDialog({
  open,
  event = null,
  initialDate = todayDateKey(),
  defaultTimezone = localTimezone(),
  tasks = [],
  notes = [],
  onClose,
  onSaved,
  onDelete,
}) {
  const isEditing = Boolean(event);
  const timeZones = useMemo(() => listTimeZonesForDatalist(), []);
  const initial = useMemo(
    () => (event ? formFromEvent(event) : { ...formFromEvent(null), startDate: initialDate, endDate: initialDate, timezone: defaultTimezone || localTimezone() }),
    [event, initialDate, defaultTimezone],
  );

  const [title, setTitle] = useState(() => event?.title || '');
  const [description, setDescription] = useState(() => event?.description || '');
  const [location, setLocation] = useState(() => event?.location || '');
  const [allDay, setAllDay] = useState(() => Boolean(initial.allDay));
  const [startDate, setStartDate] = useState(initial.startDate);
  const [startTime, setStartTime] = useState(initial.startTime);
  const [endDate, setEndDate] = useState(initial.endDate);
  const [endTime, setEndTime] = useState(initial.endTime);
  const [timezone, setTimezone] = useState(initial.timezone);
  const [color, setColor] = useState(() => event?.color || 'orange');
  const [recurrenceRule, setRecurrenceRule] = useState(() => event?.recurrenceRule || 'none');
  const [recurrenceUntil, setRecurrenceUntil] = useState(() => event?.recurrenceUntil || '');
  const [reminderMinutes, setReminderMinutes] = useState(() => (event?.reminderMinutes ?? '').toString());
  const [taskId, setTaskId] = useState(() => (event?.task?.id ? String(event.task.id) : ''));
  const [noteId, setNoteId] = useState(() => (event?.note?.id ? String(event.note.id) : ''));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const taskOptions = useMemo(() => {
    const list = [...tasks];
    if (event?.task && !list.some((task) => task.id === event.task.id)) list.unshift(event.task);
    return list;
  }, [tasks, event]);
  const noteOptions = useMemo(() => {
    const list = [...notes];
    if (event?.note && !list.some((note) => note.id === event.note.id)) list.unshift(event.note);
    return list;
  }, [notes, event]);

  async function handleSubmit(submitEvent) {
    submitEvent.preventDefault();
    const nextErrors = {};
    const cleanTitle = title.trim();
    if (!cleanTitle) nextErrors.title = 'Give the event a title.';
    else if (cleanTitle.length > 255) nextErrors.title = 'Keep the title under 255 characters.';
    if (!startDate || !endDate) nextErrors.date = 'Choose the start and end dates.';
    if (!allDay && (!startTime || !endTime)) nextErrors.date = 'Choose the start and end times.';
    if (timezone.trim() && !eventFormToPayload({ allDay, startDate, startTime, endDate, endTime, timezone }).startAt) {
      nextErrors.timezone = 'Choose a valid IANA timezone.';
    }
    let { startAt, endAt } = eventFormToPayload({
      allDay,
      startDate,
      startTime,
      endDate,
      endTime,
      timezone: timezone.trim() || 'UTC',
    });
    if (!nextErrors.date && (!startAt || !endAt)) nextErrors.date = 'Choose valid start and end times.';
    if (!nextErrors.date && new Date(endAt) <= new Date(startAt)) {
      nextErrors.date = 'The event must end after it starts.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const payload = {
        title: cleanTitle,
        description: description.trim() || null,
        location: location.trim() || null,
        all_day: allDay,
        start_at: startAt,
        end_at: endAt,
        timezone: timezone.trim() || 'UTC',
        color,
        task_id: taskId ? Number(taskId) : null,
        note_id: noteId ? Number(noteId) : null,
        recurrence_rule: recurrenceRule,
        recurrence_until: recurrenceRule === 'none' ? null : recurrenceUntil || null,
        reminder_minutes: reminderMinutes === '' ? null : Number(reminderMinutes),
      };
      const saved = isEditing ? await updateEvent(event.id, payload) : await createEvent(payload);
      toast.success(isEditing ? 'Event updated' : 'Event created');
      onSaved?.(saved);
      onClose?.();
    } catch (error) {
      setErrors({ general: getErrorMessage(error, 'Could not save the event') });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      titleId="event-dialog-title"
      onClose={onClose}
      initialFocusSelector="#event-title"
      className="reminder-dialog event-dialog"
    >
      <div className="profile-dialog__header">
        <div>
          <h2 id="event-dialog-title">{isEditing ? 'Edit event' : 'New event'}</h2>
          <p className="muted">All-day items and timed events, linked to a task or note if you like.</p>
        </div>
        <button
          type="button"
          className="profile-dialog__close"
          aria-label="Close event dialog"
          onClick={onClose}
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <form className="reminder-form event-form" onSubmit={handleSubmit} noValidate>
        <label htmlFor="event-title">Title</label>
        <input
          id="event-title"
          name="title"
          maxLength={255}
          value={title}
          onChange={(changeEvent) => setTitle(changeEvent.target.value)}
          placeholder="e.g. Design review"
          required
        />
        {errors.title && (
          <p className="field-error" role="alert">
            {errors.title}
          </p>
        )}

        <label className="reminder-form__check event-form__allday">
          <input
            type="checkbox"
            checked={allDay}
            onChange={(changeEvent) => setAllDay(changeEvent.target.checked)}
          />
          <span>All-day event</span>
        </label>

        <div className="reminder-form__row">
          <div className="reminder-form__field">
            <label htmlFor="event-start-date">Starts</label>
            <input
              id="event-start-date"
              name="start_date"
              type="date"
              value={startDate}
              onChange={(changeEvent) => {
                const value = changeEvent.target.value;
                setStartDate(value);
                if (endDate < value) setEndDate(value);
              }}
              required
            />
          </div>
          {!allDay && (
            <div className="reminder-form__field">
              <label htmlFor="event-start-time">Start time</label>
              <input
                id="event-start-time"
                name="start_time"
                type="time"
                value={startTime}
                onChange={(changeEvent) => setStartTime(changeEvent.target.value)}
                required
              />
            </div>
          )}
          <div className="reminder-form__field">
            <label htmlFor="event-end-date">{allDay ? 'Ends (inclusive)' : 'Ends'}</label>
            <input
              id="event-end-date"
              name="end_date"
              type="date"
              value={endDate}
              min={startDate}
              onChange={(changeEvent) => setEndDate(changeEvent.target.value)}
              required
            />
          </div>
          {!allDay && (
            <div className="reminder-form__field">
              <label htmlFor="event-end-time">End time</label>
              <input
                id="event-end-time"
                name="end_time"
                type="time"
                value={endTime}
                onChange={(changeEvent) => setEndTime(changeEvent.target.value)}
                required
              />
            </div>
          )}
        </div>
        {errors.date && (
          <p className="field-error" role="alert">
            {errors.date}
          </p>
        )}

        <div className="reminder-form__row">
          <div className="reminder-form__field">
            <label htmlFor="event-timezone">Timezone</label>
            <input
              id="event-timezone"
              name="timezone"
              list="event-timezone-options"
              value={timezone}
              onChange={(changeEvent) => setTimezone(changeEvent.target.value)}
              placeholder="UTC"
              autoComplete="off"
              required
            />
            <datalist id="event-timezone-options">
              {timeZones.map((zone) => (
                <option key={zone} value={zone} />
              ))}
            </datalist>
            {errors.timezone && (
              <p className="field-error" role="alert">
                {errors.timezone}
              </p>
            )}
          </div>
          <div className="reminder-form__field">
            <label htmlFor="event-location">Location (optional)</label>
            <input
              id="event-location"
              name="location"
              maxLength={255}
              value={location}
              onChange={(changeEvent) => setLocation(changeEvent.target.value)}
              placeholder="Room, address or link"
            />
          </div>
        </div>

        <fieldset className="event-form__colors">
          <legend>Color</legend>
          <div className="event-form__swatches">
            {EVENT_COLOR_OPTIONS.map((option) => (
              <button
                key={option.value}
                type="button"
                className={`event-swatch event-swatch--${option.value}${color === option.value ? ' is-selected' : ''}`}
                aria-label={option.label}
                aria-pressed={color === option.value}
                title={option.label}
                onClick={() => setColor(option.value)}
              />
            ))}
          </div>
        </fieldset>

        <div className="reminder-form__row">
          <div className="reminder-form__field">
            <label htmlFor="event-recurrence">Repeats</label>
            <select id="event-recurrence" name="recurrence" value={recurrenceRule} onChange={(changeEvent) => setRecurrenceRule(changeEvent.target.value)}>
              <option value="none">Does not repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
            </select>
          </div>
          <div className="reminder-form__field">
            <label htmlFor="event-recurrence-until">Repeat until (optional)</label>
            <input id="event-recurrence-until" name="recurrence_until" type="date" value={recurrenceUntil} min={startDate} disabled={recurrenceRule === 'none'} onChange={(changeEvent) => setRecurrenceUntil(changeEvent.target.value)} />
          </div>
          <div className="reminder-form__field">
            <label htmlFor="event-reminder">Reminder</label>
            <select id="event-reminder" name="reminder_minutes" value={reminderMinutes} onChange={(changeEvent) => setReminderMinutes(changeEvent.target.value)}>
              <option value="">No reminder</option>
              <option value="0">At start time</option>
              <option value="5">5 minutes before</option>
              <option value="15">15 minutes before</option>
              <option value="30">30 minutes before</option>
              <option value="60">1 hour before</option>
              <option value="1440">1 day before</option>
            </select>
          </div>
        </div>

        <div className="reminder-form__row">
          <div className="reminder-form__field">
            <label htmlFor="event-task">Linked task (optional)</label>
            <select
              id="event-task"
              name="task"
              value={taskId}
              onChange={(changeEvent) => setTaskId(changeEvent.target.value)}
            >
              <option value="">No linked task</option>
              {taskOptions.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
            </select>
          </div>
          <div className="reminder-form__field">
            <label htmlFor="event-note">Linked note (optional)</label>
            <select
              id="event-note"
              name="note"
              value={noteId}
              onChange={(changeEvent) => setNoteId(changeEvent.target.value)}
            >
              <option value="">No linked note</option>
              {noteOptions.map((note) => (
                <option key={note.id} value={note.id}>
                  {note.title || 'Untitled note'}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label htmlFor="event-description">Description (optional)</label>
        <textarea
          id="event-description"
          name="description"
          rows={3}
          maxLength={5000}
          value={description}
          onChange={(changeEvent) => setDescription(changeEvent.target.value)}
          placeholder="Agenda, prep notes or a reminder of what this is for"
        />

        {errors.general && (
          <p className="alert" role="alert">
            {errors.general}
          </p>
        )}

        <div className="modal-actions event-form__actions">
          {isEditing && (
            <button
              type="button"
              className="danger event-form__delete"
              onClick={() => onDelete?.(event)}
              disabled={saving}
            >
              Delete event
            </button>
          )}
          <span className="event-form__actions-spacer" />
          <button type="button" className="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" disabled={saving}>
            {saving ? 'Saving…' : isEditing ? 'Save event' : 'Create event'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
