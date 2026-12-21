import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import {
  applyAiTasks,
  extractAiTasks,
  organizeAiNotes,
  summarizeAiAudio,
  summarizeAiMeeting,
} from '../api/ai.js';
import { createNote, listNotes } from '../api/notes.js';
import { listTranscripts } from '../api/transcripts.js';
import { getErrorMessage } from '../utils/errors.js';
import { htmlToText } from '../utils/format.js';

const PRIORITIES = ['none', 'low', 'medium', 'high', 'urgent'];

function sourcePayload(sourceType, { noteId, transcriptId, text }) {
  if (sourceType === 'note') return { noteId: Number(noteId) };
  if (sourceType === 'transcript') return { transcriptId: Number(transcriptId) };
  return { text };
}

export default function AiExtractionStudio() {
  const navigate = useNavigate();
  const [sourceType, setSourceType] = useState('note');
  const [notes, setNotes] = useState([]);
  const [transcripts, setTranscripts] = useState([]);
  const [noteId, setNoteId] = useState('');
  const [transcriptId, setTranscriptId] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const [taskItems, setTaskItems] = useState(null);
  const [meeting, setMeeting] = useState(null);
  const [organized, setOrganized] = useState(null);
  const [audio, setAudio] = useState(null);
  const [savingNote, setSavingNote] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      listNotes({ limit: 50, sort: 'updated' }).catch(() => ({ notes: [] })),
      listTranscripts().catch(() => []),
    ]).then(([notesData, transcriptData]) => {
      if (!active) return;
      const available = (notesData.notes ?? []).filter((note) => !note.locked);
      setNotes(available);
      setTranscripts(Array.isArray(transcriptData) ? transcriptData : []);
      if (available.length) setNoteId((current) => current || String(available[0].id));
      const ready = (Array.isArray(transcriptData) ? transcriptData : []).filter((item) => item.content);
      if (ready.length) setTranscriptId((current) => current || String(ready[0].id));
    });
    return () => {
      active = false;
    };
  }, []);

  const payload = () => sourcePayload(sourceType, { noteId, transcriptId, text });

  const run = async (kind, fn) => {
    setBusy(kind);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(getErrorMessage(err, 'The AI request failed'));
    } finally {
      setBusy('');
    }
  };

  const handleExtract = () =>
    run('extract', async () => {
      const data = await extractAiTasks(payload());
      setTaskItems(data.items ?? []);
      setMeeting(null);
      setOrganized(null);
      setAudio(null);
      if (!data.items?.length) toast('No actionable tasks found in this text');
    });

  const handleMeeting = () =>
    run('meeting', async () => {
      const data = await summarizeAiMeeting(payload());
      setMeeting(data);
      setTaskItems(null);
      setOrganized(null);
      setAudio(null);
    });

  const handleOrganize = () =>
    run('organize', async () => {
      const data = await organizeAiNotes(payload());
      setOrganized(data);
      setTaskItems(null);
      setMeeting(null);
      setAudio(null);
    });

  const handleAudio = () =>
    run('audio', async () => {
      const data = await summarizeAiAudio(Number(transcriptId));
      setAudio(data);
      setTaskItems(null);
      setMeeting(null);
      setOrganized(null);
    });

  const updateTaskItem = (index, patch) => {
    setTaskItems((items) => items.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
  };

  const removeTaskItem = (index) => {
    setTaskItems((items) => items.filter((_, idx) => idx !== index));
  };

  const pushTasks = async (destination, items, fromMeeting = false) => {
    const cleaned = items
      .filter((item) => String(item.title ?? '').trim())
      .map((item) => ({
        title: item.title.trim(),
        description: item.description ?? '',
        priority: item.priority ?? 'medium',
        dueDate: item.dueDate ?? null,
        sourceQuote: item.sourceQuote ?? '',
      }));
    if (cleaned.length === 0) {
      toast.error('Add at least one task title first');
      return;
    }
    try {
      const result = await applyAiTasks({
        destination,
        items: cleaned,
        ...(sourceType === 'note' && noteId && !fromMeeting ? { noteId: Number(noteId) } : {}),
      });
      toast.success(`Added ${result.count} item${result.count === 1 ? '' : 's'} to ${destination === 'tasks' ? 'Tasks' : 'Inbox'}`);
      if (destination === 'tasks') navigate('/tasks');
      else navigate('/inbox');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add the tasks'));
    }
  };

  const saveOrganizedNote = async () => {
    if (!organized) return;
    setSavingNote(true);
    try {
      const saved = await createNote({ title: organized.title, content: organized.content });
      toast.success('Organised note saved');
      setOrganized(null);
      if (saved?.id) navigate(`/notes/${saved.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save the note'));
    } finally {
      setSavingNote(false);
    }
  };

  const canRun = sourceType === 'note' ? Boolean(noteId) : sourceType === 'transcript' ? Boolean(transcriptId) : text.trim().length >= 3;

  return (
    <div className="ai-studio-tab-body">
      <section className="ai-card">
        <div className="ai-section-head">
          <div>
            <h2>Source</h2>
            <p className="muted">Choose one of your notes, a transcript, or paste rough text. AI output is always a preview first.</p>
          </div>
        </div>
        <div className="ai-form">
          <div className="ai-form-row">
            <div>
              <label htmlFor="ai-source-type">Source</label>
              <select id="ai-source-type" value={sourceType} onChange={(event) => setSourceType(event.target.value)}>
                <option value="note">Note</option>
                <option value="transcript">Audio transcript</option>
                <option value="text">Paste text</option>
              </select>
            </div>
            {sourceType === 'note' && (
              <div>
                <label htmlFor="ai-source-note">Note</label>
                <select id="ai-source-note" value={noteId} onChange={(event) => setNoteId(event.target.value)}>
                  {notes.length === 0 && <option value="">No notes available</option>}
                  {notes.map((note) => (
                    <option key={note.id} value={note.id}>{note.title || `Untitled #${note.id}`}</option>
                  ))}
                </select>
              </div>
            )}
            {sourceType === 'transcript' && (
              <div>
                <label htmlFor="ai-source-transcript">Transcript</label>
                <select id="ai-source-transcript" value={transcriptId} onChange={(event) => setTranscriptId(event.target.value)}>
                  {transcripts.length === 0 && <option value="">No transcripts available</option>}
                  {transcripts.map((item) => (
                    <option key={item.id} value={item.id}>{item.title || `Transcript #${item.id}`}</option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {sourceType === 'text' && (
            <div>
              <label htmlFor="ai-source-text">Text</label>
              <textarea
                id="ai-source-text"
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="Paste meeting notes, rough ideas or a checklist…"
                maxLength={20000}
              />
            </div>
          )}
          <div className="ai-actions">
            <button type="button" className="btn btn--primary" onClick={handleExtract} disabled={!canRun || Boolean(busy)}>
              {busy === 'extract' ? 'Extracting…' : 'Extract tasks'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleMeeting} disabled={!canRun || Boolean(busy)}>
              {busy === 'meeting' ? 'Summarising…' : 'Meeting summary'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleOrganize} disabled={!canRun || Boolean(busy)}>
              {busy === 'organize' ? 'Organising…' : 'Organise notes'}
            </button>
            {sourceType === 'transcript' && (
              <button type="button" className="btn btn--ghost" onClick={handleAudio} disabled={!canRun || Boolean(busy)}>
                {busy === 'audio' ? 'Summarising…' : 'Summarise audio'}
              </button>
            )}
          </div>
        </div>
        {error && <p role="alert" className="form-error">{error}</p>}
      </section>

      {taskItems && (
        <section className="ai-card">
          <div className="ai-section-head">
            <div>
              <h2>Extracted tasks</h2>
              <p className="muted">Edit or remove any item before adding it to Tasks or Inbox.</p>
            </div>
            <span className="ai-chip">{taskItems.length} candidate{taskItems.length === 1 ? '' : 's'}</span>
          </div>
          {taskItems.length === 0 ? (
            <p className="ai-empty">No actionable tasks were found. Try selecting another note or paste more detail.</p>
          ) : (
            <>
              <ul className="ai-list">
                {taskItems.map((item, index) => (
                  <li className="ai-list-item" key={index}>
                    <div className="ai-form" style={{ gap: 8 }}>
                      <input
                        type="text"
                        aria-label={`Task title ${index + 1}`}
                        value={item.title}
                        onChange={(event) => updateTaskItem(index, { title: event.target.value })}
                      />
                      <div className="ai-actions">
                        <select
                          aria-label={`Task priority ${index + 1}`}
                          value={item.priority ?? 'medium'}
                          onChange={(event) => updateTaskItem(index, { priority: event.target.value })}
                        >
                          {PRIORITIES.map((priority) => (
                            <option key={priority} value={priority}>{priority}</option>
                          ))}
                        </select>
                        {item.dueDate && <span className="ai-chip">Due {item.dueDate}</span>}
                        {item.sourceQuote && <span className="ai-meta-line" style={{ margin: 0 }}>“{item.sourceQuote}”</span>}
                        <button type="button" className="admin-link-button" onClick={() => removeTaskItem(index)}>Remove</button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="ai-actions" style={{ marginTop: 12 }}>
                <button type="button" className="btn btn--primary" onClick={() => pushTasks('tasks', taskItems)}>
                  Add to Tasks
                </button>
                <button type="button" className="btn btn--ghost" onClick={() => pushTasks('inbox', taskItems)}>
                  Send to Inbox
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {meeting && (
        <section className="ai-card">
          <div className="ai-section-head">
            <div>
              <h2>Meeting summary</h2>
              <p className="muted">From {meeting.source?.title}</p>
            </div>
            <span className="ai-chip">{meeting.meta?.local ? 'Local engine' : meeting.meta?.provider}</span>
          </div>
          <div className="ai-result">{meeting.summary}</div>
          {meeting.attendees?.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <p className="ai-stat__label">Attendees</p>
              <div className="ai-actions">{meeting.attendees.map((name) => <span className="ai-chip" key={name}>{name}</span>)}</div>
            </div>
          )}
          {meeting.decisions?.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <p className="ai-stat__label">Decisions</p>
              <ul className="ai-list">
                {meeting.decisions.map((decision) => <li className="ai-list-item" key={decision}>{decision}</li>)}
              </ul>
            </div>
          )}
          {meeting.actionItems?.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <p className="ai-stat__label">Action items ({meeting.actionItems.length})</p>
              <ul className="ai-list">
                {meeting.actionItems.map((item, index) => (
                  <li className="ai-list-item" key={index}>
                    <strong>{item.title}</strong>
                    <p>Priority: {item.priority}{item.dueDate ? ` · Due ${item.dueDate}` : ''}</p>
                  </li>
                ))}
              </ul>
              <div className="ai-actions" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => pushTasks('tasks', meeting.actionItems, true)}
                >
                  Add action items to Tasks
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => pushTasks('inbox', meeting.actionItems, true)}
                >
                  Send to Inbox
                </button>
              </div>
            </div>
          )}
          {meeting.keyPoints?.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <p className="ai-stat__label">Key points</p>
              <ul className="ai-list">
                {meeting.keyPoints.map((point) => <li className="ai-list-item" key={point}>{point}</li>)}
              </ul>
            </div>
          )}
        </section>
      )}

      {organized && (
        <section className="ai-card">
          <div className="ai-section-head">
            <div>
              <h2>Organised note preview</h2>
              <p className="muted">Nothing is saved until you press “Save as new note”.</p>
            </div>
          </div>
          <div className="ai-result">
            <h3 className="ai-result-title">{organized.title}</h3>
            <div>{htmlToText(organized.content)}</div>
          </div>
          <div className="ai-actions" style={{ marginTop: 10 }}>
            <button type="button" className="btn btn--primary" onClick={saveOrganizedNote} disabled={savingNote}>
              {savingNote ? 'Saving…' : 'Save as new note'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setOrganized(null)} disabled={savingNote}>
              Discard
            </button>
          </div>
          <p className="ai-meta-line">{organized.notice}</p>
        </section>
      )}

      {audio && (
        <section className="ai-card">
          <div className="ai-section-head">
            <div>
              <h2>Audio summary</h2>
              <p className="muted">From {audio.source?.title}</p>
            </div>
            <span className="ai-chip">{audio.meta?.local ? 'Local engine' : audio.meta?.provider}</span>
          </div>
          <div className="ai-result">{audio.summary}</div>
          {audio.keyPoints?.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <p className="ai-stat__label">Key points</p>
              <ul className="ai-list">
                {audio.keyPoints.map((point) => <li className="ai-list-item" key={point}>{point}</li>)}
              </ul>
            </div>
          )}
          {audio.actionItems?.length > 0 && (
            <div style={{ marginTop: 10 }}>
              <p className="ai-stat__label">Action items</p>
              <ul className="ai-list">
                {audio.actionItems.map((item, index) => (
                  <li className="ai-list-item" key={index}>
                    <strong>{item.title}</strong>
                    <p>Priority: {item.priority}</p>
                  </li>
                ))}
              </ul>
              <div className="ai-actions" style={{ marginTop: 10 }}>
                <button type="button" className="btn btn--primary" onClick={() => pushTasks('tasks', audio.actionItems, true)}>
                  Add action items to Tasks
                </button>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
