import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useLocation, useNavigate } from 'react-router-dom';

import { createEvent } from '../api/events.js';
import { createNote } from '../api/notes.js';
import { createTask } from '../api/tasks.js';
import Modal from './Modal.jsx';
import { CloseIcon, CommandIcon } from './Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { localTimezone } from '../utils/notifications.js';
import { eventFormToPayload, todayDateKey } from '../utils/calendar.js';
import { PRIORITIES, PRIORITY_LABELS } from '../utils/tasks.js';

const KINDS = [
  { id: 'note', label: 'Note', submitLabel: 'Add note', placeholder: 'Note title' },
  { id: 'task', label: 'Task', submitLabel: 'Add task', placeholder: 'What needs doing?' },
  { id: 'event', label: 'Event', submitLabel: 'Add event', placeholder: 'Event title' },
];

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function plainTextToHtml(value) {
  const lines = String(value ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';
  return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
}

/**
 * Global quick add: create a note, task or all-day event from any protected
 * page without leaving the current context. Every path persists through the
 * same API used by the full dialogs.
 */
export default function QuickAddDialog({
  initialKind = 'note',
  initialTitle = '',
  onClose,
  onOpenCommandPalette,
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [kind, setKind] = useState(initialKind);
  const [title, setTitle] = useState(initialTitle);
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState('none');
  const [dueDate, setDueDate] = useState('');
  const [eventDate, setEventDate] = useState(() => todayDateKey());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const activeKind = useMemo(
    () => KINDS.find((item) => item.id === kind) ?? KINDS[0],
    [kind],
  );

  function switchKind(nextKind) {
    setKind(nextKind);
    setError('');
  }

  function announceCreated(detail) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('memospace:quick-add-created', { detail }));
    }
  }

  async function handleSubmit(submitEvent) {
    submitEvent.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError('Give it a title first.');
      return;
    }
    if (cleanTitle.length > 255) {
      setError('Keep the title under 255 characters.');
      return;
    }
    if (kind === 'event' && !eventDate) {
      setError('Choose a date for the event.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      if (kind === 'note') {
        const created = await createNote({
          title: cleanTitle,
          content: plainTextToHtml(body),
        });
        toast.success('Note created');
        onClose?.();
        if (created?.id) navigate(`/notes/${created.id}`);
      } else if (kind === 'task') {
        const created = await createTask({
          title: cleanTitle,
          status: 'pending',
          priority,
          due_date: dueDate || null,
        });
        toast.success('Task created');
        announceCreated({ type: 'task', id: created?.id });
        onClose?.();
        if (location.pathname !== '/tasks') navigate('/tasks');
      } else {
        const zone = localTimezone() || 'UTC';
        const { startAt, endAt } = eventFormToPayload({
          allDay: true,
          startDate: eventDate,
          endDate: eventDate,
          timezone: zone,
        });
        const created = await createEvent({
          title: cleanTitle,
          description: null,
          location: null,
          all_day: true,
          start_at: startAt,
          end_at: endAt,
          timezone: zone,
          color: 'orange',
          task_id: null,
          note_id: null,
        });
        toast.success('Event created');
        announceCreated({ type: 'event', id: created?.id });
        onClose?.();
        if (location.pathname !== '/calendar') navigate('/calendar');
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Could not create this item right now.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      titleId="quick-add-title"
      onClose={onClose}
      initialFocusSelector="#quick-add-title-input"
      className="quick-add-dialog"
    >
      <div className="quick-add-dialog__head">
        <div>
          <p className="eyebrow">Quick add</p>
          <h2 id="quick-add-title">Capture something</h2>
          <p className="muted">Create it now — you can organize it later.</p>
        </div>
        <button
          type="button"
          className="modal-close"
          aria-label="Close quick add"
          onClick={onClose}
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <div className="quick-add-tabs" role="tablist" aria-label="Quick add type">
        {KINDS.map((item) => {
          const selected = item.id === kind;
          return (
            <button
              key={item.id}
              id={`quick-add-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="quick-add-panel"
              tabIndex={selected ? 0 : -1}
              className={`quick-add-tab${selected ? ' is-active' : ''}`}
              onClick={() => switchKind(item.id)}
              onKeyDown={(keyEvent) => {
                if (keyEvent.key !== 'ArrowRight' && keyEvent.key !== 'ArrowLeft') return;
                keyEvent.preventDefault();
                const currentIndex = KINDS.findIndex((entry) => entry.id === kind);
                const direction = keyEvent.key === 'ArrowRight' ? 1 : -1;
                const next = KINDS[(currentIndex + direction + KINDS.length) % KINDS.length];
                switchKind(next.id);
                document.getElementById(`quick-add-tab-${next.id}`)?.focus();
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <form
        id="quick-add-panel"
        className="quick-add-form"
        role="tabpanel"
        aria-labelledby={`quick-add-tab-${kind}`}
        onSubmit={handleSubmit}
        noValidate
      >
        <label htmlFor="quick-add-title-input">Title</label>
        <input
          id="quick-add-title-input"
          name="title"
          type="text"
          value={title}
          maxLength={255}
          placeholder={activeKind.placeholder}
          onChange={(changeEvent) => {
            setTitle(changeEvent.target.value);
            if (error) setError('');
          }}
          required
        />

        {kind === 'note' && (
          <>
            <label htmlFor="quick-add-note-body">
              Note body <span className="muted">(optional)</span>
            </label>
            <textarea
              id="quick-add-note-body"
              name="body"
              rows={4}
              value={body}
              placeholder="Start writing the note…"
              onChange={(changeEvent) => setBody(changeEvent.target.value)}
            />
          </>
        )}

        {kind === 'task' && (
          <div className="quick-add-form__row">
            <div>
              <label htmlFor="quick-add-task-priority">Priority</label>
              <select
                id="quick-add-task-priority"
                name="priority"
                value={priority}
                onChange={(changeEvent) => setPriority(changeEvent.target.value)}
              >
                {PRIORITIES.map((value) => (
                  <option key={value} value={value}>
                    {PRIORITY_LABELS[value] ?? value}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="quick-add-task-due">Due date</label>
              <input
                id="quick-add-task-due"
                name="due_date"
                type="date"
                value={dueDate}
                onChange={(changeEvent) => setDueDate(changeEvent.target.value)}
              />
            </div>
          </div>
        )}

        {kind === 'event' && (
          <>
            <label htmlFor="quick-add-event-date">Date</label>
            <input
              id="quick-add-event-date"
              name="event_date"
              type="date"
              value={eventDate}
              onChange={(changeEvent) => setEventDate(changeEvent.target.value)}
              required
            />
            <p className="muted quick-add-hint">
              Creates an all-day event. Open it from the calendar to add a time or links.
            </p>
          </>
        )}

        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}

        <div className="quick-add-actions">
          <button type="button" className="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" disabled={saving}>
            {saving ? 'Saving…' : activeKind.submitLabel}
          </button>
        </div>

        {onOpenCommandPalette && (
          <button
            type="button"
            className="quick-add-dialog__commands"
            onClick={onOpenCommandPalette}
          >
            <CommandIcon size={15} aria-hidden="true" />
            <span>Open command menu</span>
            <kbd>Ctrl/⌘ K</kbd>
          </button>
        )}
      </form>
    </Modal>
  );
}
