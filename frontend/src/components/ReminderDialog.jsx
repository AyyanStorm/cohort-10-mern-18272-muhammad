import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';

import Modal from './Modal.jsx';
import { CloseIcon } from './Icons.jsx';
import { createReminder, updateReminder } from '../api/reminders.js';
import { getErrorMessage } from '../utils/errors.js';
import {
  defaultReminderWallTime,
  isoToZonedWallTime,
  listTimeZonesForDatalist,
  localTimezone,
  zonedWallTimeToIso,
} from '../utils/notifications.js';

const REPEAT_OPTIONS = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'weekdays', label: 'Weekdays (Mon–Fri)' },
];

const CHANNEL_OPTIONS = [
  { value: 'in_app', label: 'In app' },
  { value: 'browser', label: 'Browser' },
  { value: 'email', label: 'Email' },
];

export default function ReminderDialog({
  open,
  onClose,
  reminder = null,
  tasks = [],
  defaultTimezone = 'UTC',
  emailDeliveryAvailable = false,
  onSaved,
}) {
  const isEditing = Boolean(reminder);
  const timeZones = useMemo(() => listTimeZonesForDatalist(), []);
  const initialZone = reminder?.timezone || defaultTimezone || localTimezone() || 'UTC';
  const [title, setTitle] = useState(() => reminder?.title || '');
  const [message, setMessage] = useState(() => reminder?.message || '');
  const [taskId, setTaskId] = useState(() => (reminder?.taskId ? String(reminder.taskId) : ''));
  const [wallTime, setWallTime] = useState(() =>
    reminder?.remindAt
      ? isoToZonedWallTime(reminder.remindAt, initialZone)
      : defaultReminderWallTime(initialZone),
  );
  const [timezone, setTimezone] = useState(initialZone);
  const [repeatRule, setRepeatRule] = useState(() => reminder?.repeatRule || 'none');
  const [repeatUntil, setRepeatUntil] = useState(() => reminder?.repeatUntil || '');
  const [channels, setChannels] = useState(() =>
    reminder?.channels?.length ? reminder.channels : ['in_app'],
  );
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const taskOptions = useMemo(() => {
    const list = [...tasks];
    if (reminder?.task && !list.some((task) => task.id === reminder.task.id)) {
      list.unshift(reminder.task);
    }
    return list;
  }, [tasks, reminder]);

  function toggleChannel(value) {
    setChannels((current) =>
      current.includes(value) ? current.filter((channel) => channel !== value) : [...current, value],
    );
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};
    const cleanTitle = title.trim();
    if (!cleanTitle) nextErrors.title = 'Give the reminder a title.';
    else if (cleanTitle.length > 255) nextErrors.title = 'Keep the title under 255 characters.';
    if (!wallTime) nextErrors.remindAt = 'Choose a date and time.';
    if (!timezone.trim()) nextErrors.timezone = 'Enter a timezone.';
    if (channels.length === 0) nextErrors.channels = 'Choose at least one channel.';
    if (repeatRule !== 'none' && repeatUntil && wallTime && repeatUntil < wallTime.slice(0, 10)) {
      nextErrors.repeatUntil = 'Repeat until cannot be before the reminder date.';
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    const remindAt = zonedWallTimeToIso(wallTime, timezone.trim());
    if (!remindAt) {
      setErrors({ remindAt: 'That date or timezone is not valid.' });
      return;
    }

    const payload = {
      title: cleanTitle,
      message: message.trim(),
      task_id: taskId ? Number(taskId) : null,
      remind_at: remindAt,
      timezone: timezone.trim(),
      repeat_rule: repeatRule,
      repeat_until: repeatRule === 'none' ? null : repeatUntil || null,
      channels,
    };

    setSaving(true);
    setErrors({});
    try {
      const saved = isEditing
        ? await updateReminder(reminder.id, payload)
        : await createReminder(payload);
      toast.success(isEditing ? 'Reminder updated' : 'Reminder scheduled');
      onSaved?.(saved);
      onClose?.();
    } catch (err) {
      setErrors({ general: getErrorMessage(err, 'Could not save this reminder') });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      titleId="reminder-dialog-title"
      onClose={onClose}
      initialFocusSelector="#reminder-title"
      className="reminder-dialog"
    >
      <div className="profile-dialog__header">
        <div>
          <h2 id="reminder-dialog-title">{isEditing ? 'Edit reminder' : 'New reminder'}</h2>
          <p className="muted">
            Dates and times are interpreted in the timezone you choose below.
          </p>
        </div>
        <button
          type="button"
          className="profile-dialog__close"
          aria-label="Close reminder dialog"
          onClick={onClose}
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <form className="reminder-form" onSubmit={handleSubmit} noValidate>
        <label htmlFor="reminder-title">Title</label>
        <input
          id="reminder-title"
          name="title"
          maxLength={255}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="e.g. Review project milestones"
          required
        />
        {errors.title && (
          <p className="field-error" role="alert">
            {errors.title}
          </p>
        )}

        <label htmlFor="reminder-message">Message (optional)</label>
        <textarea
          id="reminder-message"
          name="message"
          rows={2}
          maxLength={2000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="A little context for future you"
        />

        <label htmlFor="reminder-task">Linked task (optional)</label>
        <select
          id="reminder-task"
          name="task"
          value={taskId}
          onChange={(event) => setTaskId(event.target.value)}
        >
          <option value="">No linked task (standalone)</option>
          {taskOptions.map((task) => (
            <option key={task.id} value={task.id}>
              {task.title}
            </option>
          ))}
        </select>

        <div className="reminder-form__row">
          <div className="reminder-form__field">
            <label htmlFor="reminder-when">Date &amp; time</label>
            <input
              id="reminder-when"
              name="remind_at"
              type="datetime-local"
              value={wallTime}
              onChange={(event) => setWallTime(event.target.value)}
              required
            />
            {errors.remindAt && (
              <p className="field-error" role="alert">
                {errors.remindAt}
              </p>
            )}
          </div>
          <div className="reminder-form__field">
            <label htmlFor="reminder-timezone">Timezone</label>
            <input
              id="reminder-timezone"
              name="timezone"
              list="reminder-timezone-options"
              value={timezone}
              onChange={(event) => setTimezone(event.target.value)}
              placeholder="UTC"
              autoComplete="off"
              required
            />
            <datalist id="reminder-timezone-options">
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
        </div>

        <div className="reminder-form__row">
          <div className="reminder-form__field">
            <label htmlFor="reminder-repeat">Repeat</label>
            <select
              id="reminder-repeat"
              name="repeat_rule"
              value={repeatRule}
              onChange={(event) => setRepeatRule(event.target.value)}
            >
              {REPEAT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          {repeatRule !== 'none' && (
            <div className="reminder-form__field">
              <label htmlFor="reminder-repeat-until">Repeat until (optional)</label>
              <input
                id="reminder-repeat-until"
                name="repeat_until"
                type="date"
                value={repeatUntil}
                onChange={(event) => setRepeatUntil(event.target.value)}
              />
              {errors.repeatUntil && (
                <p className="field-error" role="alert">
                  {errors.repeatUntil}
                </p>
              )}
            </div>
          )}
        </div>

        <fieldset className="reminder-form__channels">
          <legend>Channels</legend>
          <div className="reminder-form__channel-row">
            {CHANNEL_OPTIONS.map((option) => (
              <label key={option.value} className="reminder-form__check">
                <input
                  type="checkbox"
                  checked={channels.includes(option.value)}
                  onChange={() => toggleChannel(option.value)}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
          <p className="muted reminder-form__hint">
            {emailDeliveryAvailable
              ? 'Browser and email delivery also follow your notification preferences. Email delivery is active now.'
              : 'Browser and email delivery also follow your notification preferences. Email stays blocked until the sender domain is verified.'}
          </p>
          {errors.channels && (
            <p className="field-error" role="alert">
              {errors.channels}
            </p>
          )}
        </fieldset>

        {errors.general && (
          <p className="alert" role="alert">
            {errors.general}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" disabled={saving}>
            {saving ? 'Saving…' : isEditing ? 'Save reminder' : 'Schedule reminder'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
