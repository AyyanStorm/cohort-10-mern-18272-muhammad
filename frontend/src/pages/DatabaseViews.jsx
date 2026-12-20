import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import {
  createDatabaseView,
  deleteDatabaseView,
  getDatabaseViewRows,
  listDatabaseViews,
  universalSearch,
} from '../api/databaseViews.js';
import { getErrorMessage } from '../utils/errors.js';
import Logo from '../components/Logo.jsx';
import { FileTextIcon, PlusIcon, TrashIcon } from '../components/Icons.jsx';

const VIEW_TYPES = [
  { value: 'table', label: 'Table' },
  { value: 'board', label: 'Board' },
  { value: 'calendar', label: 'Calendar' },
  { value: 'gallery', label: 'Gallery' },
];
const NOTE_TYPES = ['', 'note', 'wiki', 'daily', 'weekly', 'monthly'];
const SORTS = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'created', label: 'Newest first' },
  { value: 'title', label: 'Title A–Z' },
];

export default function DatabaseViews() {
  const navigate = useNavigate();
  const [views, setViews] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [rows, setRows] = useState([]);
  const [activeView, setActiveView] = useState(null);
  const [name, setName] = useState('');
  const [viewType, setViewType] = useState('table');
  const [searchFilter, setSearchFilter] = useState('');
  const [noteType, setNoteType] = useState('');
  const [sort, setSort] = useState('updated');
  const [universalQuery, setUniversalQuery] = useState('');
  const [universal, setUniversal] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadViews = useCallback(async (selectId = null) => {
    try {
      const list = await listDatabaseViews();
      setViews(list);
      setSelectedId((current) => selectId ?? current ?? list[0]?.id ?? null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load saved views'));
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() { await Promise.resolve(); if (active) await loadViews(); }
    init();
    return () => { active = false; };
  }, [loadViews]);

  useEffect(() => {
    let active = true;
    async function loadRows() {
      await Promise.resolve();
      if (!active) return;
      if (!selectedId) {
        setRows([]);
        setActiveView(null);
        return;
      }
      try {
        const data = await getDatabaseViewRows(selectedId);
        if (!active) return;
        setActiveView(data.view);
        setRows(data.rows ?? []);
      } catch (err) {
        if (active) toast.error(getErrorMessage(err, 'Could not load view rows'));
      }
    }
    loadRows();
    return () => { active = false; };
  }, [selectedId]);

  async function handleCreate(event) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const created = await createDatabaseView({
        name: name.trim(),
        view_type: viewType,
        filters: { search: searchFilter.trim(), note_type: noteType || null, sort },
      });
      setName('');
      toast.success('View created');
      await loadViews(created.id);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create the view'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id) {
    try {
      await deleteDatabaseView(id);
      const next = views.filter((view) => view.id !== id);
      setViews(next);
      setSelectedId(next[0]?.id ?? null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the view'));
    }
  }

  async function runUniversal(event) {
    event.preventDefault();
    if (!universalQuery.trim()) {
      setUniversal(null);
      return;
    }
    try {
      setUniversal(await universalSearch(universalQuery.trim()));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Search failed'));
    }
  }

  const boardGroups = useMemo(() => {
    const groups = new Map();
    for (const row of rows) {
      const key = row.noteType || 'note';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    return Array.from(groups.entries());
  }, [rows]);

  return (
    <main id="main-content" className="shell shell--dashboard knowledge-shell">
      <header className="app-header projects-header">
        <button type="button" className="menu-btn" onClick={() => navigate('/knowledge')}><FileTextIcon size={18} /><span>Knowledge</span></button>
        <div className="brand"><Logo /><span className="brand__name">Views and search</span></div>
        <div className="header-actions" />
      </header>

      <section className="knowledge-card">
        <h2>Universal search</h2>
        <form className="knowledge-form knowledge-form--row" onSubmit={runUniversal}>
          <input type="search" value={universalQuery} onChange={(event) => setUniversalQuery(event.target.value)} placeholder="Search notes, tasks, projects and events…" aria-label="Universal search query" />
          <button type="submit" className="btn btn--primary">Search</button>
        </form>
        {universal && (
          <div className="views-universal">
            <div><h3>Notes</h3>{universal.notes.length === 0 ? <p className="muted">No notes found.</p> : universal.notes.map((note) => <button key={note.id} type="button" className="link-btn" onClick={() => navigate(`/notes/${note.id}`)}>{note.title || 'Untitled note'}</button>)}</div>
            <div><h3>Tasks</h3>{universal.tasks.length === 0 ? <p className="muted">No tasks found.</p> : universal.tasks.map((task) => <button key={task.id} type="button" className="link-btn" onClick={() => navigate('/tasks')}>{task.title}</button>)}</div>
            <div><h3>Projects</h3>{universal.projects.length === 0 ? <p className="muted">No projects found.</p> : universal.projects.map((project) => <button key={project.id} type="button" className="link-btn" onClick={() => navigate('/projects')}>{project.name}</button>)}</div>
            <div><h3>Events</h3>{universal.events.length === 0 ? <p className="muted">No events found.</p> : universal.events.map((event) => <button key={event.id} type="button" className="link-btn" onClick={() => navigate('/calendar')}>{event.title}</button>)}</div>
            <div><h3>Documents</h3>{(universal.documents ?? []).length === 0 ? <p className="muted">No documents found.</p> : universal.documents.map((item) => <button key={item.attachmentId} type="button" className="link-btn" onClick={() => navigate('/files')}>{item.title}</button>)}</div>
            <div><h3>Transcripts</h3>{(universal.transcripts ?? []).length === 0 ? <p className="muted">No transcripts found.</p> : universal.transcripts.map((item) => <button key={item.id} type="button" className="link-btn" onClick={() => navigate(`/notes/${item.noteId}`)}>{item.title}</button>)}</div>
          </div>
        )}
      </section>

      <div className="canvas-layout">
        <aside className="knowledge-card canvas-sidebar">
          <h2>Saved database views</h2>
          <form className="knowledge-form" onSubmit={handleCreate}>
            <input value={name} onChange={(event) => setName(event.target.value)} placeholder="View name" maxLength={100} aria-label="View name" />
            <select value={viewType} onChange={(event) => setViewType(event.target.value)} aria-label="View layout">
              {VIEW_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <input value={searchFilter} onChange={(event) => setSearchFilter(event.target.value)} placeholder="Title contains…" aria-label="Filter by title" />
            <select value={noteType} onChange={(event) => setNoteType(event.target.value)} aria-label="Filter by note type">
              {NOTE_TYPES.map((value) => <option key={value || 'all'} value={value}>{value ? value : 'All note types'}</option>)}
            </select>
            <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort views">
              {SORTS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
            <button type="submit" className="btn btn--primary" disabled={busy || !name.trim()}><PlusIcon size={15} /> Create view</button>
          </form>
          <ul className="knowledge-collection-list">
            {views.map((view) => (
              <li key={view.id}>
                <button type="button" className={`link-btn${selectedId === view.id ? ' link-btn--active' : ''}`} onClick={() => setSelectedId(view.id)}>{view.name} <small>({view.viewType})</small></button>
              </li>
            ))}
          </ul>
        </aside>

        <section className="knowledge-card canvas-main">
          {!activeView ? <p className="muted">Create a database view to browse matching notes as a table, board, calendar or gallery.</p> : (
            <>
              <div className="project-view__toolbar">
                <strong>{activeView.name}</strong>
                <span className="muted">{rows.length} rows</span>
                <button type="button" className="icon-text-btn icon-text-btn--danger project-view__delete" onClick={() => handleDelete(activeView.id)}><TrashIcon size={14} /> Delete view</button>
              </div>
              {activeView.viewType === 'table' && (
                <div className="views-table-wrap">
                  <table className="views-table">
                    <thead><tr><th>Title</th><th>Type</th><th>Folder</th><th>Updated</th></tr></thead>
                    <tbody>
                      {rows.map((row) => (
                        <tr key={row.id}><td><button type="button" className="link-btn" onClick={() => navigate(`/notes/${row.id}`)}>{row.title || 'Untitled note'}</button></td><td>{row.noteType}</td><td>{row.folderName || '—'}</td><td>{new Date(row.updatedAt).toLocaleDateString()}</td></tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {activeView.viewType === 'board' && (
                <div className="views-board">
                  {boardGroups.map(([group, items]) => (
                    <div key={group} className="views-board__column">
                      <h3>{group}</h3>
                      {items.map((row) => <button key={row.id} type="button" className="views-board__card" onClick={() => navigate(`/notes/${row.id}`)}>{row.title || 'Untitled note'}</button>)}
                    </div>
                  ))}
                </div>
              )}
              {activeView.viewType === 'calendar' && (
                <div className="views-calendar">
                  {rows.slice(0, 31).map((row) => (
                    <button key={row.id} type="button" className="views-calendar__cell" onClick={() => navigate(`/notes/${row.id}`)}>
                      <span>{new Date(row.updatedAt).getUTCDate()}</span>
                      <small>{row.title || 'Untitled'}</small>
                    </button>
                  ))}
                </div>
              )}
              {activeView.viewType === 'gallery' && (
                <div className="views-gallery">
                  {rows.map((row) => (
                    <button key={row.id} type="button" className="views-gallery__card" onClick={() => navigate(`/notes/${row.id}`)}>
                      <strong>{row.title || 'Untitled note'}</strong>
                      <span>{row.noteType} · {row.folderName || 'No folder'}</span>
                    </button>
                  ))}
                </div>
              )}
              {rows.length === 0 && <p className="muted">No notes match this view’s filters yet.</p>}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
