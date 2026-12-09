import { useCallback, useEffect, useMemo, useState } from 'react';

import { createItem, deleteItem, fetchHealth, fetchItems, toggleItem } from './api.js';

const EMPTY_FORM = { title: '', description: '' };

export default function App() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [health, setHealth] = useState(null);

  const load = useCallback(async () => {
    try {
      const [data, healthData] = await Promise.all([fetchItems(), fetchHealth().catch(() => null)]);
      setItems(data);
      setHealth(healthData);
      setStatus('ready');
      setError('');
    } catch (err) {
      setStatus('error');
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const done = items.filter((item) => item.completed).length;
    return { total: items.length, done, open: items.length - done };
  }, [items]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function onSubmit(event) {
    event.preventDefault();
    const title = form.title.trim();
    if (!title) return;

    setSaving(true);
    try {
      const created = await createItem({ title, description: form.description.trim() });
      setItems((current) => [created, ...current]);
      setForm(EMPTY_FORM);
      setError('');
      setStatus('ready');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function onToggle(item) {
    // Optimistic flip, rolled back if the API rejects it.
    setItems((current) =>
      current.map((row) => (row.id === item.id ? { ...row, completed: !row.completed } : row)),
    );
    try {
      const updated = await toggleItem(item);
      setItems((current) => current.map((row) => (row.id === updated.id ? updated : row)));
    } catch (err) {
      setItems((current) =>
        current.map((row) => (row.id === item.id ? { ...row, completed: item.completed } : row)),
      );
      setError(err.message);
    }
  }

  async function onDelete(id) {
    const snapshot = items;
    setItems((current) => current.filter((row) => row.id !== id));
    try {
      await deleteItem(id);
    } catch (err) {
      setItems(snapshot);
      setError(err.message);
    }
  }

  return (
    <div className="shell">
      <header className="hero">
        <div>
          <p className="eyebrow">Docker Compose · React 19 · Express 5 · MySQL 8.4</p>
          <h1>Task Board</h1>
          <p className="subtitle">
            A three-service sample app: the React frontend calls the Express API, which persists
            everything in MySQL.
          </p>
        </div>
        <span className={`pill ${health?.database === 'up' ? 'pill-ok' : 'pill-warn'}`}>
          <span className="dot" />
          {health?.database === 'up' ? 'API + MySQL online' : 'Checking services…'}
        </span>
      </header>

      <section className="stats">
        <article>
          <span>Total</span>
          <strong>{counts.total}</strong>
        </article>
        <article>
          <span>Open</span>
          <strong>{counts.open}</strong>
        </article>
        <article>
          <span>Done</span>
          <strong>{counts.done}</strong>
        </article>
      </section>

      <form className="card form" onSubmit={onSubmit}>
        <h2>Add a task</h2>
        <label htmlFor="title">Title</label>
        <input
          id="title"
          name="title"
          value={form.title}
          onChange={updateField}
          maxLength={255}
          placeholder="Ship the assignment"
          required
        />
        <label htmlFor="description">Description</label>
        <textarea
          id="description"
          name="description"
          value={form.description}
          onChange={updateField}
          maxLength={2000}
          rows={2}
          placeholder="Optional detail for this task"
        />
        <div className="form-footer">
          <button type="submit" disabled={saving || !form.title.trim()}>
            {saving ? 'Saving…' : 'Add task'}
          </button>
          <button
            type="button"
            className="ghost"
            onClick={load}
            disabled={status === 'loading'}
          >
            Refresh
          </button>
        </div>
      </form>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <section className="card list">
        <h2>Task list</h2>
        {status === 'loading' && <p className="muted">Loading tasks…</p>}
        {status === 'error' && <p className="muted">Could not reach the API. Check the backend logs.</p>}
        {status === 'ready' && items.length === 0 && (
          <p className="muted">No tasks yet. Add the first one above.</p>
        )}
        <ul>
          {items.map((item) => (
            <li key={item.id} className={item.completed ? 'done' : ''}>
              <button
                type="button"
                className="check"
                aria-label={item.completed ? 'Mark as open' : 'Mark as done'}
                aria-pressed={item.completed}
                onClick={() => onToggle(item)}
              >
                {item.completed ? '✓' : ''}
              </button>
              <div className="content">
                <p className="title">{item.title}</p>
                {item.description && <p className="desc">{item.description}</p>}
                <p className="meta">#{item.id} · created {formatDate(item.created_at)}</p>
              </div>
              <button
                type="button"
                className="delete"
                aria-label={`Delete ${item.title}`}
                onClick={() => onDelete(item.id)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      </section>

      <footer className="foot">
        Backend health: {health?.status ?? 'unknown'} · uptime {health?.uptime ?? '—'}s
      </footer>
    </div>
  );
}

function formatDate(value) {
  if (!value) return 'just now';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'just now';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
