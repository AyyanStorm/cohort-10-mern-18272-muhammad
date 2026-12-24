import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { listNotes } from '../api/notes.js';
import {
  createCollection,
  createPeriodicNote,
  createWikiNote,
  deleteCollection,
  getCollectionNotes,
  getNoteLinks,
  getNoteProperties,
  listCollections,
  listWikiNotes,
  setNoteProperties,
  linkNoteEntity,
  unlinkNoteEntity,
} from '../api/knowledge.js';
import { listProjects } from '../api/projects.js';
import { listTasks } from '../api/tasks.js';
import Logo from '../components/Logo.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import { FileTextIcon, PlusIcon, TrashIcon } from '../components/Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';

function LinkList({ title, items, empty, onOpen }) {
  return (
    <div className="knowledge-links__group">
      <h3>{title} <small>{items.length}</small></h3>
      {items.length === 0 ? <p className="muted">{empty}</p> : (
        <ul>
          {items.map((item) => (
            <li key={`${title}-${item.id}`}>
              <button type="button" className="link-btn" onClick={() => onOpen(item.id)}>{item.title || 'Untitled note'}</button>
              {item.context && <small>{item.context}</small>}
              {item.shared_tags ? <small>{item.shared_tags} shared tags</small> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Knowledge() {
  const navigate = useNavigate();
  const [notes, setNotes] = useState([]);
  const [wiki, setWiki] = useState([]);
  const [selectedNoteId, setSelectedNoteId] = useState('');
  const [links, setLinks] = useState({ outgoing: [], backlinks: [], related: [], entityLinks: [] });
  const [propertiesText, setPropertiesText] = useState('');
  const [wikiForm, setWikiForm] = useState({ title: '', content: '' });
  const [collections, setCollections] = useState([]);
  const [collectionName, setCollectionName] = useState('');
  const [collectionType, setCollectionType] = useState('wiki');
  const [collectionNotes, setCollectionNotes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [entityType, setEntityType] = useState('project');
  const [entityTarget, setEntityTarget] = useState('');
  const [projects, setProjects] = useState([]);
  const [taskOptions, setTaskOptions] = useState([]);

  const loadBase = useCallback(async () => {
    try {
      const [noteList, wikiList, collectionList, projectList, taskList] = await Promise.all([
        listNotes({ limit: 50, sort: 'updated' }),
        listWikiNotes(),
        listCollections(),
        listProjects(),
        listTasks({ limit: 100 }),
      ]);
      setProjects(projectList);
      setTaskOptions(taskList?.tasks ?? []);
      setNotes(Array.isArray(noteList) ? noteList : noteList?.notes ?? []);
      setWiki(wikiList);
      setCollections(collectionList);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load knowledge hub'));
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      await Promise.resolve();
      if (!active) return;
      await loadBase();
    }
    load();
    return () => { active = false; };
  }, [loadBase]);

  useEffect(() => {
    if (!selectedNoteId) return undefined;
    let active = true;
    Promise.resolve()
      .then(async () => {
        const [linkData, props] = await Promise.all([
          getNoteLinks(Number(selectedNoteId)),
          getNoteProperties(Number(selectedNoteId)),
        ]);
        if (!active) return;
        setLinks(linkData);
        setPropertiesText(props.map((item) => `${item.key}=${item.value}`).join('\n'));
      })
      .catch((err) => {
        if (active) toast.error(getErrorMessage(err, 'Could not load note links'));
      });
    return () => { active = false; };
  }, [selectedNoteId]);

  async function openPeriodic(period) {
    setBusy(true);
    try {
      const { note } = await createPeriodicNote({ period });
      navigate(`/notes/${note.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not open the note'));
    } finally {
      setBusy(false);
    }
  }

  async function submitWiki(event) {
    event.preventDefault();
    if (!wikiForm.title.trim() && !wikiForm.content.trim()) {
      toast.error('Give the wiki page a title or some content');
      return;
    }
    setBusy(true);
    try {
      const note = await createWikiNote(wikiForm);
      toast.success('Wiki page created');
      setWikiForm({ title: '', content: '' });
      navigate(`/notes/${note.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create the wiki page'));
    } finally {
      setBusy(false);
    }
  }

  async function saveProperties(event) {
    event.preventDefault();
    if (!selectedNoteId) return;
    const properties = propertiesText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const index = line.indexOf('=');
        const key = (index >= 0 ? line.slice(0, index) : line).trim();
        const value = index >= 0 ? line.slice(index + 1).trim() : '';
        const type = /^\d+(\.\d+)?$/.test(value) ? 'number' : /^\d{4}-\d{2}-\d{2}$/.test(value) ? 'date' : 'text';
        return { key, value, type };
      });
    try {
      await setNoteProperties(Number(selectedNoteId), properties);
      toast.success('Properties saved');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save properties'));
    }
  }

  async function submitCollection(event) {
    event.preventDefault();
    if (!collectionName.trim()) return;
    try {
      const collection = await createCollection({ name: collectionName.trim(), filter: { note_type: collectionType } });
      setCollections((current) => [collection, ...current]);
      setCollectionName('');
      toast.success('Collection created');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create the collection'));
    }
  }

  async function openCollection(collection) {
    try {
      const data = await getCollectionNotes(collection.id);
      setCollectionNotes(data);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load collection'));
    }
  }

  return (
    <main id="main-content" className="shell shell--dashboard knowledge-shell">
      <header className="app-header projects-header knowledge-header">
        <div className="app-header__top">
          <div className="app-header__brand">
            <button
              type="button"
              className="menu-button"
              onClick={() => navigate('/')}
              aria-label="Back to notes"
              title="Back to notes"
            >
              <FileTextIcon size={20} />
            </button>
            <Logo className="app-header__logo" size={32} onClick={() => navigate('/')} />
            <WorkspaceSwitcher variant="compact" />
          </div>
          <div className="header-actions">
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/knowledge/graph')}>Note graph</button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/knowledge/canvas')}>Canvas</button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/views')}>Views</button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/databases')}>Databases</button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/files')}>Files</button>
            <button type="button" className="btn btn--ghost" onClick={() => navigate('/clips')}>Web clips</button>
          </div>
        </div>
      </header>

      <div className="knowledge-grid">
        <section className="knowledge-card">
          <h2>Daily, weekly & monthly notes</h2>
          <p className="muted">Open today&apos;s dated page or jump into this week&apos;s or month&apos;s planner note.</p>
          <div className="knowledge-actions">
            {['daily', 'weekly', 'monthly'].map((period) => (
              <button key={period} type="button" className="btn btn--ghost" disabled={busy} onClick={() => openPeriodic(period)}>
                {period[0].toUpperCase() + period.slice(1)} note
              </button>
            ))}
          </div>
        </section>

        <section className="knowledge-card">
          <h2>Wiki pages</h2>
          <form className="knowledge-form" onSubmit={submitWiki}>
            <input value={wikiForm.title} onChange={(event) => setWikiForm((f) => ({ ...f, title: event.target.value }))} placeholder="Page title" maxLength={255} aria-label="Wiki page title" />
            <textarea rows={2} value={wikiForm.content} onChange={(event) => setWikiForm((f) => ({ ...f, content: event.target.value }))} placeholder="Start writing…" aria-label="Wiki page content" />
            <button type="submit" className="btn btn--primary" disabled={busy}><PlusIcon size={15} /> Create wiki page</button>
          </form>
          {wiki.length > 0 && (
            <ul className="knowledge-note-list">
              {wiki.slice(0, 6).map((note) => (
                <li key={note.id}><button type="button" className="link-btn" onClick={() => navigate(`/notes/${note.id}`)}>{note.title}</button></li>
              ))}
            </ul>
          )}
        </section>

        <section className="knowledge-card knowledge-card--wide">
          <h2>Links, backlinks & related notes</h2>
          <label htmlFor="knowledge-note-select">Pick a note</label>
          <select id="knowledge-note-select" value={selectedNoteId} onChange={(event) => setSelectedNoteId(event.target.value)}>
            <option value="">Select a note…</option>
            {notes.map((note) => <option key={note.id} value={String(note.id)}>{note.title || 'Untitled note'}</option>)}
          </select>
          {selectedNoteId && (
            <div className="knowledge-links">
              <LinkList title="Links to" items={links.outgoing} empty="No outgoing links. Use [[Note title]] in the note body." onOpen={(id) => navigate(`/notes/${id}`)} />
              <LinkList title="Backlinks" items={links.backlinks} empty="No notes link here yet." onOpen={(id) => navigate(`/notes/${id}`)} />
              <LinkList title="Related notes" items={links.related} empty="No related notes by shared tags yet." onOpen={(id) => navigate(`/notes/${id}`)} />
            </div>
          )}
          {selectedNoteId && (
            <div className="knowledge-entity-links">
              <h3>Linked projects and tasks</h3>
              <div className="knowledge-form knowledge-form--row">
                <select value={entityType} onChange={(event) => { setEntityType(event.target.value); setEntityTarget(''); }} aria-label="Entity link type">
                  <option value="project">Project</option>
                  <option value="task">Task</option>
                </select>
                <select value={entityTarget} onChange={(event) => setEntityTarget(event.target.value)} aria-label="Entity link target">
                  <option value="">Choose {entityType}…</option>
                  {(entityType === 'project' ? projects : taskOptions).map((item) => <option key={item.id} value={String(item.id)}>{item.name || item.title}</option>)}
                </select>
                <button type="button" className="btn btn--primary" disabled={!entityTarget} onClick={async () => {
                  try {
                    const link = await linkNoteEntity(Number(selectedNoteId), { target_type: entityType, target_id: Number(entityTarget) });
                    setLinks((current) => ({ ...current, entityLinks: [...(current.entityLinks ?? []), link] }));
                    setEntityTarget('');
                    toast.success('Link added');
                  } catch (err) {
                    toast.error(getErrorMessage(err, 'Could not add the link'));
                  }
                }}>Link</button>
              </div>
              <ul className="knowledge-collection-list">
                {(links.entityLinks ?? []).map((link) => {
                  const target = link.target_type === 'project' ? projects.find((item) => item.id === link.target_id) : taskOptions.find((item) => item.id === link.target_id);
                  return (
                    <li key={link.id}>
                      <span>{link.target_type === 'project' ? 'Project' : 'Task'}: {target?.name || target?.title || `#${link.target_id}`}</span>
                      <button type="button" className="project-column__delete" aria-label="Remove entity link" onClick={async () => {
                        try {
                          await unlinkNoteEntity(Number(selectedNoteId), link.id);
                          setLinks((current) => ({ ...current, entityLinks: (current.entityLinks ?? []).filter((item) => item.id !== link.id) }));
                        } catch (err) {
                          toast.error(getErrorMessage(err, 'Could not remove the link'));
                        }
                      }}><TrashIcon size={13} /></button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        <section className="knowledge-card">
          <h2>Custom properties</h2>
          {!selectedNoteId ? <p className="muted">Select a note above to edit key=value properties.</p> : (
            <form className="knowledge-form" onSubmit={saveProperties}>
              <label htmlFor="knowledge-properties">Properties (one per line, key=value)</label>
              <textarea id="knowledge-properties" rows={5} value={propertiesText} onChange={(event) => setPropertiesText(event.target.value)} placeholder={'author=Luhmann\nrating=5'} />
              <button type="submit" className="btn btn--primary">Save properties</button>
            </form>
          )}
        </section>

        <section className="knowledge-card">
          <h2>Collections</h2>
          <form className="knowledge-form knowledge-form--row" onSubmit={submitCollection}>
            <input value={collectionName} onChange={(event) => setCollectionName(event.target.value)} placeholder="Collection name" maxLength={100} aria-label="Collection name" />
            <select value={collectionType} onChange={(event) => setCollectionType(event.target.value)} aria-label="Collection note type">
              <option value="note">Notes</option>
              <option value="wiki">Wiki pages</option>
              <option value="daily">Daily notes</option>
              <option value="weekly">Weekly notes</option>
              <option value="monthly">Monthly notes</option>
            </select>
            <button type="submit" className="btn btn--primary"><PlusIcon size={15} /> Add</button>
          </form>
          <ul className="knowledge-collection-list">
            {collections.map((collection) => (
              <li key={collection.id}>
                <button type="button" className="link-btn" onClick={() => openCollection(collection)}>{collection.name}</button>
                <button type="button" className="project-column__delete" aria-label={`Delete ${collection.name}`} onClick={async () => {
                  try {
                    await deleteCollection(collection.id);
                    setCollections((current) => current.filter((item) => item.id !== collection.id));
                    setCollectionNotes((current) => (current?.collection?.id === collection.id ? null : current));
                  } catch (err) {
                    toast.error(getErrorMessage(err, 'Could not delete collection'));
                  }
                }}><TrashIcon size={13} /></button>
              </li>
            ))}
          </ul>
          {collectionNotes && (
            <div className="knowledge-collection-notes">
              <strong>{collectionNotes.collection.name}</strong>
              {collectionNotes.notes.length === 0 ? <p className="muted">No notes in this collection yet.</p> : (
                <ul>{collectionNotes.notes.map((note) => <li key={note.id}><button type="button" className="link-btn" onClick={() => navigate(`/notes/${note.id}`)}>{note.title}</button></li>)}</ul>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
