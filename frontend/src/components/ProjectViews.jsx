import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

import { createProjectView, updateProjectView } from '../api/projects.js';
import { CloseIcon, TrashIcon } from './Icons.jsx';
import Modal from './Modal.jsx';
import { getErrorMessage } from '../utils/errors.js';

const VIEW_TYPES = [
  { value: 'table', label: 'Table' },
  { value: 'list', label: 'List' },
  { value: 'timeline', label: 'Timeline' },
  { value: 'calendar', label: 'Calendar' },
  { value: 'gantt', label: 'Gantt' },
];
const STATUS_LABELS = { pending: 'To do', in_progress: 'In progress', completed: 'Completed' };
const PRIORITY_LABELS = { low: 'Low', medium: 'Medium', high: 'High' };

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function dateKey(value) {
  if (!value) return null;
  return String(value).slice(0, 10);
}

function shiftDay(key, days) {
  const date = new Date(`${key}T00:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function filterAndSortTasks(tasks, config = {}) {
  const filtered = tasks.filter((task) => (!config.status || task.status === config.status) && (!config.priority || task.priority === config.priority));
  const sorted = [...filtered];
  if (config.sort === 'title') sorted.sort((a, b) => a.title.localeCompare(b.title));
  else if (config.sort === 'priority') {
    const order = { high: 0, medium: 1, low: 2, none: 3 };
    sorted.sort((a, b) => (order[a.priority ?? 'none'] ?? 3) - (order[b.priority ?? 'none'] ?? 3));
  } else if (config.sort === 'created_at') sorted.sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')));
  else sorted.sort((a, b) => String(a.due_date ?? '9999-12-31').localeCompare(String(b.due_date ?? '9999-12-31')));
  return sorted;
}

function TableView({ tasks, columns }) {
  const columnName = (id) => columns.find((column) => column.id === id)?.name ?? '—';
  if (tasks.length === 0) return <p className="muted project-view-empty">No tasks match this view.</p>;
  return (
    <div className="project-table-wrap">
      <table className="project-table">
        <thead>
          <tr><th>Task</th><th>Status</th><th>Priority</th><th>Due</th><th>Column</th><th>Progress</th></tr>
        </thead>
        <tbody>
          {tasks.map((task) => (
            <tr key={task.id}>
              <td>{task.title}</td>
              <td>{STATUS_LABELS[task.status] ?? task.status}</td>
              <td>{PRIORITY_LABELS[task.priority] ?? 'None'}</td>
              <td>{formatDate(task.due_date)}</td>
              <td>{columnName(task.board_column_id)}</td>
              <td>{task.progress ?? 0}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ListView({ tasks, columns, config }) {
  const groupBy = config.groupBy === 'priority' ? 'priority' : config.groupBy === 'column' ? 'column' : 'status';
  const groups = new Map();
  const keyFor = (task) => {
    if (groupBy === 'priority') return PRIORITY_LABELS[task.priority] ?? 'None';
    if (groupBy === 'column') return columns.find((column) => column.id === task.board_column_id)?.name ?? 'No column';
    return STATUS_LABELS[task.status] ?? task.status;
  };
  for (const task of tasks) {
    const key = keyFor(task);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(task);
  }
  if (tasks.length === 0) return <p className="muted project-view-empty">No tasks match this view.</p>;
  return (
    <div className="project-list-view">
      {[...groups.entries()].map(([group, items]) => (
        <section key={group} className="project-list-group">
          <h3>{group} <small>{items.length}</small></h3>
          <ul>
            {items.map((task) => (
              <li key={task.id}>
                <strong>{task.title}</strong>
                <span>{formatDate(task.due_date)} · {PRIORITY_LABELS[task.priority] ?? 'None'} priority</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function TimelineView({ tasks, gantt = false }) {
  const range = useMemo(() => {
    const keys = [];
    for (const task of tasks) {
      const start = dateKey(task.created_at);
      const end = task.due_date || start;
      if (start) keys.push(start);
      if (end) keys.push(end);
    }
    const today = new Date().toISOString().slice(0, 10);
    keys.push(today);
    const min = keys.reduce((value, item) => (item < value ? item : value), keys[0] ?? today);
    const max = keys.reduce((value, item) => (item > value ? item : value), keys[0] ?? today);
    let start = shiftDay(min, -2);
    let end = shiftDay(max, 2);
    if (shiftDay(start, 14) > end) end = shiftDay(start, 14);
    return { start, end, startTime: new Date(`${start}T00:00:00`).getTime(), endTime: new Date(`${end}T23:59:59`).getTime() };
  }, [tasks]);

  if (tasks.length === 0) return <p className="muted project-view-empty">No tasks match this view.</p>;
  return (
    <div className={`project-timeline${gantt ? ' project-timeline--gantt' : ''}`}>
      <div className="project-timeline__axis"><span>{formatDate(range.start)}</span><span>{formatDate(range.end)}</span></div>
      {tasks.map((task) => {
        const startKey = dateKey(task.created_at) || range.start;
        const endKey = task.due_date || startKey;
        const start = Math.max(range.startTime, new Date(`${startKey}T00:00:00`).getTime());
        const end = Math.min(range.endTime, new Date(`${endKey}T23:59:59`).getTime());
        const total = range.endTime - range.startTime || 1;
        const left = Math.max(0, ((start - range.startTime) / total) * 100);
        const width = Math.max(2, ((Math.max(end, start + 86400000) - start) / total) * 100);
        return (
          <div key={task.id} className="project-timeline__row">
            <div className="project-timeline__label"><strong>{task.title}</strong><small>{formatDate(task.due_date)}</small></div>
            <div className="project-timeline__track">
              <span className={`project-timeline__bar project-timeline__bar--${task.status}`} style={{ left: `${left}%`, width: `${Math.min(100 - left, width)}%` }} title={`${task.title} — ${formatDate(task.due_date)}`} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CalendarView({ tasks }) {
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const byDate = useMemo(() => {
    const map = new Map();
    for (const task of tasks) {
      const key = dateKey(task.due_date);
      if (!key) continue;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(task);
    }
    return map;
  }, [tasks]);
  const [year, monthNumber] = month.split('-').map(Number);
  const first = new Date(year, monthNumber - 1, 1);
  const daysInMonth = new Date(year, monthNumber, 0).getDate();
  const leading = (first.getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < leading; i += 1) cells.push(null);
  for (let day = 1; day <= daysInMonth; day += 1) cells.push(`${month}-${String(day).padStart(2, '0')}`);
  const stepMonth = (delta) => {
    const date = new Date(year, monthNumber - 1 + delta, 1);
    setMonth(`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`);
  };
  return (
    <div className="project-calendar">
      <div className="project-calendar__bar">
        <button type="button" className="icon-text-btn" onClick={() => stepMonth(-1)}>Prev</button>
        <strong>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
        <button type="button" className="icon-text-btn" onClick={() => stepMonth(1)}>Next</button>
      </div>
      <div className="project-calendar__weekdays">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => <span key={day}>{day}</span>)}</div>
      <div className="project-calendar__grid">
        {cells.map((key, index) => (
          <div key={key ?? `blank-${index}`} className={`project-calendar__cell${key ? '' : ' project-calendar__cell--blank'}`}>
            {key && <span className="project-calendar__day">{Number(key.slice(-2))}</span>}
            {key && (byDate.get(key) ?? []).slice(0, 3).map((task) => (
              <span key={task.id} className={`project-calendar__task project-calendar__task--${task.status}`} title={task.title}>{task.title}</span>
            ))}
            {key && (byDate.get(key)?.length ?? 0) > 3 && <small>+{byDate.get(key).length - 3} more</small>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ViewEditor({ open, projectId, onClose, onSaved }) {
  const [name, setName] = useState('');
  const [type, setType] = useState('table');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [sort, setSort] = useState('due_date');
  const [isDefault, setIsDefault] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    Promise.resolve().then(() => {
      setName('');
      setType('table');
      setStatus('');
      setPriority('');
      setSort('due_date');
      setIsDefault(false);
      setSaving(false);
    });
  }, [open]);

  if (!open) return null;

  async function submit(event) {
    event.preventDefault();
    if (!name.trim()) {
      toast.error('View name is required');
      return;
    }
    setSaving(true);
    try {
      const config = { sort };
      if (status) config.status = status;
      if (priority) config.priority = priority;
      const view = await createProjectView(projectId, { name: name.trim(), type, config, isDefault });
      toast.success('View saved');
      await onSaved(view);
      onClose();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the view'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} titleId="view-dialog-title" onClose={onClose} initialFocusSelector=".project-form__name" className="project-dialog">
      <div className="project-dialog__head">
        <h2 id="view-dialog-title">New saved view</h2>
        <button type="button" className="modal-close" aria-label="Close view dialog" onClick={onClose}><CloseIcon size={18} /></button>
      </div>
      <form className="project-form" onSubmit={submit}>
        <label htmlFor="view-name">Name</label>
        <input id="view-name" className="project-form__name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="High priority" disabled={saving} />
        <label htmlFor="view-type">Layout</label>
        <select id="view-type" value={type} onChange={(event) => setType(event.target.value)} disabled={saving}>
          {VIEW_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <div className="project-form__row">
          <div>
            <label htmlFor="view-status">Status filter</label>
            <select id="view-status" value={status} onChange={(event) => setStatus(event.target.value)} disabled={saving}>
              <option value="">Any status</option>
              <option value="pending">To do</option>
              <option value="in_progress">In progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>
          <div>
            <label htmlFor="view-priority">Priority filter</label>
            <select id="view-priority" value={priority} onChange={(event) => setPriority(event.target.value)} disabled={saving}>
              <option value="">Any priority</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>
        <label htmlFor="view-sort">Sort by</label>
        <select id="view-sort" value={sort} onChange={(event) => setSort(event.target.value)} disabled={saving}>
          <option value="due_date">Due date</option>
          <option value="priority">Priority</option>
          <option value="title">Title</option>
          <option value="created_at">Newest</option>
        </select>
        <label className="project-form__check">
          <input type="checkbox" checked={isDefault} onChange={(event) => setIsDefault(event.target.checked)} disabled={saving} />
          <span>Make this the default view</span>
        </label>
        <div className="project-form__actions">
          <button type="button" className="btn btn--ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="submit" className="btn btn--primary" disabled={saving}>Save view</button>
        </div>
      </form>
    </Modal>
  );
}

export function ProjectViews({ projectId, views, activeViewId, tasks, columns, onDeleteView, onViewUpdated }) {
  const view = views.find((item) => item.id === activeViewId);
  const visibleTasks = useMemo(() => filterAndSortTasks(tasks, view?.config), [tasks, view?.config]);
  if (!view) return null;

  async function saveConfig(patch) {
    try {
      await updateProjectView(projectId, view.id, { config: { ...view.config, ...patch } });
      toast.success('View updated');
      await onViewUpdated?.();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not update the view'));
    }
  }

  return (
    <section className="project-view" aria-label={`${view.name} view`}>
      <div className="project-view__toolbar">
        <strong>{view.name}</strong>
        <span className="muted">{visibleTasks.length} of {tasks.length} tasks</span>
        <label className="project-view__filter">
          <span>Status</span>
          <select value={view.config?.status ?? ''} onChange={(event) => saveConfig({ status: event.target.value || undefined })} aria-label={`${view.name} status filter`}>
            <option value="">Any</option>
            <option value="pending">To do</option>
            <option value="in_progress">In progress</option>
            <option value="completed">Completed</option>
          </select>
        </label>
        <label className="project-view__filter">
          <span>Priority</span>
          <select value={view.config?.priority ?? ''} onChange={(event) => saveConfig({ priority: event.target.value || undefined })} aria-label={`${view.name} priority filter`}>
            <option value="">Any</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </label>
        <button type="button" className="icon-text-btn icon-text-btn--danger project-view__delete" onClick={() => onDeleteView(view.id)}>
          <TrashIcon size={14} /> Delete view
        </button>
      </div>
      {view.type === 'table' && <TableView tasks={visibleTasks} columns={columns} />}
      {view.type === 'list' && <ListView tasks={visibleTasks} columns={columns} config={view.config ?? {}} />}
      {view.type === 'timeline' && <TimelineView tasks={visibleTasks} />}
      {view.type === 'gantt' && <TimelineView tasks={visibleTasks} gantt />}
      {view.type === 'calendar' && <CalendarView tasks={visibleTasks} />}
    </section>
  );
}
