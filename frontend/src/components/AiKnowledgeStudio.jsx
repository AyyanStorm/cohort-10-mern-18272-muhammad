import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import {
  askNotes,
  getDuplicateNotes,
  getOrganizeSuggestions,
  getRelatedNotes,
  searchAiNotes,
} from '../api/ai.js';
import { listNotes } from '../api/notes.js';
import { getErrorMessage } from '../utils/errors.js';

function NoteLink({ noteId, title, snippet, navigate, meta }) {
  return (
    <button
      type="button"
      className="ai-citation"
      onClick={() => navigate(`/notes/${noteId}`)}
    >
      <strong>{title || `Note #${noteId}`} {meta && <span className="ai-badge">{meta}</span>}</strong>
      {snippet && <span>{snippet}</span>}
    </button>
  );
}

export default function AiKnowledgeStudio() {
  const navigate = useNavigate();
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(null);
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState('');

  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  const [notes, setNotes] = useState([]);
  const [noteId, setNoteId] = useState('');
  const [related, setRelated] = useState(null);
  const [organize, setOrganize] = useState(null);
  const [duplicates, setDuplicates] = useState(null);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let active = true;
    listNotes({ limit: 50, sort: 'updated' })
      .then((data) => {
        if (!active) return;
        const available = (data.notes ?? []).filter((note) => !note.locked);
        setNotes(available);
        if (available.length && !noteId) setNoteId(String(available[0].id));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAsk = async (event) => {
    event.preventDefault();
    if (!question.trim()) return;
    setAsking(true);
    setAskError('');
    try {
      setAnswer(await askNotes(question.trim()));
    } catch (err) {
      setAskError(getErrorMessage(err, 'Could not answer that question'));
    } finally {
      setAsking(false);
    }
  };

  const handleSearch = async (event) => {
    event.preventDefault();
    if (query.trim().length < 2) return;
    setSearching(true);
    setSearchError('');
    try {
      setResults(await searchAiNotes(query.trim()));
    } catch (err) {
      setSearchError(getErrorMessage(err, 'Search failed'));
    } finally {
      setSearching(false);
    }
  };

  const handleRelated = async () => {
    if (!noteId) return;
    setBusy('related');
    try {
      setRelated(await getRelatedNotes(noteId));
      setOrganize(null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not find related notes'));
    } finally {
      setBusy('');
    }
  };

  const handleOrganize = async () => {
    if (!noteId) return;
    setBusy('organize');
    try {
      setOrganize(await getOrganizeSuggestions(noteId));
      setRelated(null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not suggest tags'));
    } finally {
      setBusy('');
    }
  };

  const handleDuplicates = async () => {
    setBusy('duplicates');
    try {
      setDuplicates(await getDuplicateNotes());
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not scan for duplicates'));
    } finally {
      setBusy('');
    }
  };

  const selectedNote = notes.find((note) => String(note.id) === String(noteId));

  return (
    <div className="ai-studio-tab-body">
      <div className="ai-grid-two">
        <section className="ai-card">
          <div className="ai-section-head">
            <div>
              <h2>Ask your notes</h2>
              <p className="muted">Get grounded answers with citations from your own notes only.</p>
            </div>
          </div>
          <form className="ai-form" onSubmit={handleAsk}>
            <label htmlFor="ai-ask-question">Question</label>
            <input
              id="ai-ask-question"
              type="text"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="e.g. What did I decide about the launch timeline?"
              maxLength={500}
              disabled={asking}
            />
            <div className="ai-actions">
              <button type="submit" className="btn btn--primary" disabled={asking || !question.trim()}>
                {asking ? 'Searching your notes…' : 'Ask notes'}
              </button>
            </div>
          </form>
          {askError && <p role="alert" className="form-error">{askError}</p>}
          {answer && (
            <div style={{ marginTop: 14 }}>
              <p className="ai-stat__label">Answer</p>
              <div className="ai-result">{answer.answer}</div>
              {answer.citations?.length > 0 ? (
                <div className="ai-citation-list" aria-label="Citations">
                  {answer.citations.map((citation) => (
                    <NoteLink
                      key={`${citation.noteId}-${citation.chunkIndex}`}
                      noteId={citation.noteId}
                      title={citation.title}
                      snippet={citation.snippet}
                      meta={`score ${Math.round(citation.score * 100)}%`}
                      navigate={navigate}
                    />
                  ))}
                </div>
              ) : (
                <p className="ai-empty">No citations. This answer is not based on a matching note.</p>
              )}
              <p className="ai-meta-line">
                {answer.meta?.local ? 'Local engine' : answer.meta?.provider}
                {answer.meta?.cached ? ' · cached' : ''} · {answer.notice}
              </p>
            </div>
          )}
        </section>

        <section className="ai-card">
          <div className="ai-section-head">
            <div>
              <h2>Semantic search</h2>
              <p className="muted">Hybrid keyword + vector search across your notes.</p>
            </div>
          </div>
          <form className="ai-form" onSubmit={handleSearch}>
            <label htmlFor="ai-semantic-query">Search your notes</label>
            <input
              id="ai-semantic-query"
              type="text"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Describe the idea you are looking for"
              maxLength={400}
              disabled={searching}
            />
            <div className="ai-actions">
              <button type="submit" className="btn btn--primary" disabled={searching || query.trim().length < 2}>
                {searching ? 'Searching…' : 'Search'}
              </button>
            </div>
          </form>
          {searchError && <p role="alert" className="form-error">{searchError}</p>}
          {results && (
            <div style={{ marginTop: 12 }}>
              {results.results.length === 0 ? (
                <p className="ai-empty">No matching notes found.</p>
              ) : (
                <ul className="ai-list">
                  {results.results.map((item) => (
                    <li key={item.noteId}>
                      <button
                        type="button"
                        className="ai-list-item ai-list-item--button"
                        onClick={() => navigate(`/notes/${item.noteId}`)}
                      >
                        <strong>{item.title}</strong>
                        <p>{item.snippet}</p>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="ai-meta-line">{results.notice}</p>
            </div>
          )}
        </section>
      </div>

      <section className="ai-card">
        <div className="ai-section-head">
          <div>
            <h2>Connections &amp; cleanup</h2>
            <p className="muted">Find related notes, duplicate candidates and organising suggestions.</p>
          </div>
        </div>
        <div className="ai-form-row">
          <div className="ai-form">
            <label htmlFor="ai-note-picker">Pick a note</label>
            <select id="ai-note-picker" value={noteId} onChange={(event) => setNoteId(event.target.value)}>
              {notes.length === 0 && <option value="">No notes available</option>}
              {notes.map((note) => (
                <option key={note.id} value={note.id}>{note.title || `Untitled #${note.id}`}</option>
              ))}
            </select>
          </div>
          <div className="ai-actions" style={{ alignSelf: 'end', paddingBottom: 4 }}>
            <button type="button" className="btn btn--ghost" onClick={handleRelated} disabled={!noteId || busy === 'related'}>
              {busy === 'related' ? 'Finding…' : 'Related notes'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleOrganize} disabled={!noteId || busy === 'organize'}>
              {busy === 'organize' ? 'Thinking…' : 'Suggest tags & folder'}
            </button>
            <button type="button" className="btn btn--ghost" onClick={handleDuplicates} disabled={busy === 'duplicates'}>
              {busy === 'duplicates' ? 'Scanning…' : 'Find duplicates'}
            </button>
          </div>
        </div>

        {related && (
          <div style={{ marginTop: 12 }}>
            <p className="ai-stat__label">Related to “{related.noteId === selectedNote?.id ? selectedNote.title : `#${related.noteId}`}”</p>
            {related.related.length === 0 ? (
              <p className="ai-empty">No closely related notes yet.</p>
            ) : (
              <div className="ai-citation-list">
                {related.related.map((item) => (
                  <NoteLink
                    key={item.noteId}
                    noteId={item.noteId}
                    title={item.title}
                    snippet={item.snippet}
                    meta={`${Math.round(item.score * 100)}% similar`}
                    navigate={navigate}
                  />
                ))}
              </div>
            )}
            <p className="ai-meta-line">{related.notice}</p>
          </div>
        )}

        {organize && (
          <div style={{ marginTop: 12 }}>
            <p className="ai-stat__label">Organising suggestions</p>
            <div className="ai-actions" style={{ marginTop: 6 }}>
              {organize.tags.map((tag) => (
                <span className="ai-chip" key={tag.name}>
                  {tag.existing ? 'Existing tag: ' : 'Suggested tag: '}{tag.name}
                </span>
              ))}
              {organize.folder && <span className="ai-chip">Folder: {organize.folder}</span>}
            </div>
            {organize.tags.length === 0 && !organize.folder && (
              <p className="ai-empty">No tag or folder suggestions for this note.</p>
            )}
            <p className="ai-meta-line">{organize.notice}</p>
          </div>
        )}

        {duplicates && (
          <div style={{ marginTop: 12 }}>
            <p className="ai-stat__label">
              Duplicate candidates ({duplicates.pairs.length}) across {duplicates.scanned} notes
            </p>
            {duplicates.pairs.length === 0 ? (
              <p className="ai-empty">No duplicates above the similarity threshold.</p>
            ) : (
              <ul className="ai-list">
                {duplicates.pairs.map((pair) => (
                  <li className="ai-list-item" key={`${pair.first.id}-${pair.second.id}`}>
                    <div className="ai-actions">
                      <button type="button" className="admin-link-button" onClick={() => navigate(`/notes/${pair.first.id}`)}>
                        {pair.first.title || `Note #${pair.first.id}`}
                      </button>
                      <span aria-hidden="true">→</span>
                      <button type="button" className="admin-link-button" onClick={() => navigate(`/notes/${pair.second.id}`)}>
                        {pair.second.title || `Note #${pair.second.id}`}
                      </button>
                      <span className="ai-badge">{Math.round(pair.similarity * 100)}% similar</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <p className="ai-meta-line">{duplicates.notice}</p>
          </div>
        )}
      </section>
    </div>
  );
}
