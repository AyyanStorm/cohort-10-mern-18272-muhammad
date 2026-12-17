import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from 'react-router-dom';

import {
  acceptAiSuggestions,
  createNote,
  dismissAiSuggestions,
  getNote,
  refreshAiSuggestions,
  updateNote,
} from '../api/notes.js';
import { attachTagToNote, detachTagFromNote, listTags } from '../api/tags.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FullPageLoader from '../components/FullPageLoader.jsx';
import RichTextEditor from '../components/RichTextEditor.jsx';
import { getErrorMessage } from '../utils/errors.js';

const AI_POLL_INTERVAL_MS = 3_000;
const AI_POLL_TIMEOUT_MS = 60_000;
// Typing fires a change per keystroke; wait for a pause before spending a save.
const AUTOSAVE_DELAY_MS = 2_000;
const TAG_MAX_LENGTH = 50;

function formatSavedAt(date) {
  return date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export default function NoteEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const noteId = Number(id);
  const isEditing = Boolean(id);

  const [title, setTitle] = useState('');
  const [folder, setFolder] = useState('');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState('idle');
  const [savedAt, setSavedAt] = useState(null);
  const [error, setError] = useState('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const metaDirty = useRef(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [tags, setTags] = useState([]);
  const [allTags, setAllTags] = useState([]);
  const [tagInput, setTagInput] = useState('');
  const [tagBusy, setTagBusy] = useState(false);
  const [tagNotice, setTagNotice] = useState('');
  const pollStartedAt = useRef(null);
  // What the backend currently has, so the autosave can tell real edits from the
  // initial load and from a save it has already completed.
  const savedContent = useRef(null);
  // Latest body, readable from callbacks that outlive the render that made them.
  const contentRef = useRef('');
  // Content that failed to save: blocks the debounce from silently re-firing;
  // the retry button clears it.
  const failedContent = useRef(null);
  const retryKind = useRef('content');

  useEffect(() => {
    if (!isEditing) return undefined;

    let active = true;

    getNote(noteId)
      .then((note) => {
        if (!active) return;
        setTitle(note.title);
        setFolder(note.folder || '');
        setContent(note.content || '');
        contentRef.current = note.content || '';
        savedContent.current = note.content || '';
        metaDirty.current = false;
        setHasUnsavedChanges(false);
        setAiSuggestions(note.aiSuggestions ?? null);
        setTags(note.tags ?? []);
        setError('');
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, 'Could not load this note'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [noteId, isEditing]);

  // Autocomplete source for the tag input: every tag the user already owns.
  useEffect(() => {
    if (!isEditing) return undefined;

    let active = true;
    listTags()
      .then((data) => {
        if (active) setAllTags(data.tags ?? []);
      })
      .catch(() => {
        // Autocomplete is a convenience; the input still works without it.
      });

    return () => {
      active = false;
    };
  }, [isEditing]);

  // Poll only while the note is being analysed, and never for more than a minute.
  useEffect(() => {
    if (!isEditing || aiSuggestions?.status !== 'pending') return undefined;

    pollStartedAt.current = pollStartedAt.current ?? Date.now();
    const startedAt = pollStartedAt.current;

    const timer = setInterval(async () => {
      if (Date.now() - startedAt >= AI_POLL_TIMEOUT_MS) {
        clearInterval(timer);
        return;
      }

      try {
        const note = await getNote(noteId);
        setAiSuggestions(note.aiSuggestions ?? null);
      } catch {
        // A failed poll is not worth surfacing; the next tick tries again.
      }
    }, AI_POLL_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [isEditing, noteId, aiSuggestions?.status]);

  useEffect(() => {
    if (aiSuggestions?.status !== 'pending') pollStartedAt.current = null;
  }, [aiSuggestions?.status]);

  const saveContent = useCallback(
    async (pending) => {
      setSaving(true);
      setSaveStatus('saving');
      setError('');
      try {
        await updateNote(noteId, { content: pending });
        savedContent.current = pending;
        failedContent.current = null;
        setSavedAt(new Date());
        setSaveStatus('saved');
        // Only clean if nothing newer arrived while the request was in flight and
        // no title/folder edit is still waiting for the Save button.
        if (contentRef.current === pending && !metaDirty.current) {
          setHasUnsavedChanges(false);
        }
      } catch {
        // The status line carries the failure and the Retry action; the raw
        // network/server message is not shown to the user.
        failedContent.current = pending;
        retryKind.current = 'content';
        setSaveStatus('error');
      } finally {
        setSaving(false);
      }
    },
    [noteId],
  );

  // Debounced content save: one request per pause, never one per keystroke, and
  // never while a save is already in flight. Only the body is sent, so a slow
  // autosave can never overwrite a newer title or folder.
  useEffect(() => {
    if (!isEditing || loading || saving) return undefined;
    if (savedContent.current === null || content === savedContent.current) return undefined;
    // After a failure the debounce must not loop on its own; the retry button
    // (or a fresh edit) starts the next attempt.
    if (failedContent.current === content) return undefined;

    const pending = content;
    const timer = setTimeout(() => saveContent(pending), AUTOSAVE_DELAY_MS);

    return () => clearTimeout(timer);
  }, [content, isEditing, loading, saving, noteId, saveContent]);

  function handleRetrySave() {
    if (retryKind.current === 'full') {
      persistFull();
      return;
    }
    const pending = contentRef.current;
    failedContent.current = null;
    if (pending !== savedContent.current) saveContent(pending);
  }

  // Warn before the tab closes when edits have not reached the server yet.
  useEffect(() => {
    if (!hasUnsavedChanges) return undefined;

    function handleBeforeUnload(event) {
      event.preventDefault();
      event.returnValue = '';
      return '';
    }

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  function markDirty() {
    setHasUnsavedChanges(true);
  }

  // Explicit, user-initiated adoption of the suggestion: the AI never writes into
  // the title field by itself, the user presses this button and then saves.
  function applySuggestedTitle() {
    if (!aiSuggestions?.title) return;
    setTitle(aiSuggestions.title);
    metaDirty.current = true;
    markDirty();
  }

  async function persistFull() {
    const hasContent = content.replace(/<[^>]*>/g, '').trim().length > 0;
    if (!title.trim() && !hasContent) {
      setError('Add a title or some content before saving');
      return;
    }

    setSaving(true);
    setSaveStatus('saving');
    retryKind.current = 'full';
    setError('');
    try {
      if (isEditing) {
        await updateNote(noteId, { title: title.trim(), content, folder: folder.trim() });
      } else {
        await createNote({ title: title.trim(), content, folder: folder.trim() });
      }
      savedContent.current = content;
      failedContent.current = null;
      metaDirty.current = false;
      setHasUnsavedChanges(false);
      setSavedAt(new Date());
      setSaveStatus('saved');
      toast.success('Note saved');
      navigate('/', { replace: true });
    } catch (err) {
      failedContent.current = contentRef.current;
      setSaveStatus('error');
      const message = getErrorMessage(err, 'Could not save the note');
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  function handleSave(event) {
    event.preventDefault();
    persistFull();
  }

  async function handleAddTag() {
    const raw = tagInput.replace(/^#+/, '').trim().slice(0, TAG_MAX_LENGTH);
    if (!raw || tagBusy || !isEditing) return;

    // Already on this note (case-insensitive): say so instead of round-tripping.
    if (tags.some((tag) => tag.name.toLowerCase() === raw.toLowerCase())) {
      setTagNotice('Tag already added');
      return;
    }

    const existing = allTags.find((tag) => tag.name.toLowerCase() === raw.toLowerCase());
    setTagBusy(true);
    setTagNotice('');
    try {
      const data = existing
        ? await attachTagToNote(noteId, { tagId: existing.id })
        : await attachTagToNote(noteId, { name: raw });
      setTags(data.tags ?? []);
      setTagInput('');
      if (!existing) {
        // The new tag should be offered in the autocomplete straight away.
        const fresh = await listTags().catch(() => null);
        if (fresh) setAllTags(fresh.tags ?? []);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add the tag'));
    } finally {
      setTagBusy(false);
    }
  }

  async function handleRemoveTag(tagId) {
    if (tagBusy) return;
    setTagBusy(true);
    setTagNotice('');
    try {
      const data = await detachTagFromNote(noteId, tagId);
      setTags(data.tags ?? []);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not remove the tag'));
    } finally {
      setTagBusy(false);
    }
  }

  function handleCancel() {
    if (hasUnsavedChanges) {
      setConfirmDiscard(true);
      return;
    }
    navigate('/');
  }

  async function handleAcceptAi() {
    setAiBusy(true);
    try {
      const note = await acceptAiSuggestions(noteId, {
        tags: aiSuggestions?.tags ?? [],
        folder: aiSuggestions?.folder ?? '',
      });
      setAiSuggestions(note.aiSuggestions ?? null);
      toast.success('Suggestions applied');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not apply the suggestions'));
    } finally {
      setAiBusy(false);
    }
  }

  async function handleDismissAi() {
    setAiBusy(true);
    try {
      const note = await dismissAiSuggestions(noteId);
      setAiSuggestions(note.aiSuggestions ?? null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not dismiss the suggestions'));
    } finally {
      setAiBusy(false);
    }
  }

  // Re-run the analysis on demand: the only way back after a dismiss, a failure,
  // or a note that was too short the first time.
  async function handleRefreshAi() {
    setAiBusy(true);
    try {
      const { note, queued } = await refreshAiSuggestions(noteId);
      setAiSuggestions(note.aiSuggestions ?? null);
      if (!queued) {
        toast.error('AI suggestions are turned off — enable them in your profile');
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not request suggestions'));
    } finally {
      setAiBusy(false);
    }
  }

  const aiStatus = aiSuggestions?.status ?? 'disabled';
  const showAiPanel = isEditing;

  const aiHasSuggestions =
    Boolean(aiSuggestions?.title) ||
    (aiSuggestions?.tags?.length ?? 0) > 0 ||
    Boolean(aiSuggestions?.folder);

  if (loading) {
    return <FullPageLoader label="Loading note…" />;
  }

  return (
    <main className="shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">{isEditing ? 'Edit note' : 'New note'}</p>
          <h1>
            {isEditing ? (
              <>
                Edit your <em className="heading-accent">note</em>
              </>
            ) : (
              <>
                Write a <em className="heading-accent">note</em>
              </>
            )}
          </h1>
        </div>
      </header>

      {saveStatus !== 'idle' && (
        <div
          className="save-status"
          data-state={saveStatus}
          role="status"
          data-testid="save-status"
        >
          {saveStatus === 'saving' && <span>Saving…</span>}
          {saveStatus === 'saved' && savedAt && (
            <span>
              Saved at <time dateTime={savedAt.toISOString()}>{formatSavedAt(savedAt)}</time>
            </span>
          )}
          {saveStatus === 'error' && (
            <>
              <span>Couldn&apos;t save — retry</span>
              <button type="button" className="ghost save-status__retry" onClick={handleRetrySave}>
                Retry
              </button>
            </>
          )}
        </div>
      )}

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      <form className="card editor" onSubmit={handleSave} noValidate>
        <label htmlFor="note-title">Title</label>
        <input
          id="note-title"
          name="title"
          value={title}
          maxLength={255}
          placeholder="Note title"
          onChange={(event) => {
            setTitle(event.target.value);
            metaDirty.current = true;
            markDirty();
          }}
        />

        <label htmlFor="note-folder">
          Folder <span className="muted">(optional)</span>
        </label>
        <input
          id="note-folder"
          name="folder"
          value={folder}
          maxLength={100}
          placeholder="No folder"
          onChange={(event) => {
            setFolder(event.target.value);
            metaDirty.current = true;
            markDirty();
          }}
        />

        <label htmlFor="note-tag-input">Tags</label>
        {isEditing ? (
          <div className="tag-editor">
            {tags.length > 0 && (
              <ul className="chip-list" aria-label="Tags on this note">
                {tags.map((tag) => (
                  <li className="chip chip--removable" key={tag.id}>
                    <span>{tag.name}</span>
                    <button
                      type="button"
                      className="chip__remove"
                      aria-label={`Remove tag ${tag.name}`}
                      onClick={() => handleRemoveTag(tag.id)}
                      disabled={tagBusy}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <input
              id="note-tag-input"
              name="tag"
              list="tag-suggestions"
              value={tagInput}
              maxLength={TAG_MAX_LENGTH}
              placeholder="Add a tag and press Enter"
              onChange={(event) => {
                setTagInput(event.target.value);
                if (tagNotice) setTagNotice('');
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ',') {
                  // Enter or comma adds a tag; neither may submit the note form
                  // or leave the comma in the input.
                  event.preventDefault();
                  handleAddTag();
                }
              }}
            />
            {tagNotice && (
              <p className="tag-notice" role="alert">
                {tagNotice}
              </p>
            )}
            <datalist id="tag-suggestions">
              {allTags
                .filter((tag) => !tags.some((onNote) => onNote.id === tag.id))
                .map((tag) => (
                  <option key={tag.id} value={tag.name} />
                ))}
            </datalist>
          </div>
        ) : (
          <p className="muted">Save the note first, then add tags from this page.</p>
        )}

        <label>Content</label>
        <RichTextEditor
          key={id || 'new'}
          noteId={isEditing ? noteId : null}
          initialContent={content}
          onChange={(html) => {
            contentRef.current = html;
            setContent(html);
            markDirty();
          }}
        />

        <div className="editor-actions editor-actions--sticky">
          <button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save note'}
          </button>
          <button type="button" className="ghost" onClick={handleCancel}>
            Cancel
          </button>
        </div>
      </form>

      {showAiPanel && (
        <section className="card ai-panel" aria-label="AI suggestions">
          <div className="ai-panel-header">
            <p className="eyebrow">AI suggestions</p>
            {aiStatus === 'pending' && (
              <span className="ai-analyzing" role="status">
                Analyzing…
              </span>
            )}
          </div>

          {aiStatus === 'disabled' && (
            <p className="muted">
              No suggestions yet for this note. Generate them once it has more than 30
              characters of text.
            </p>
          )}

          {aiStatus === 'failed' && (
            <p className="muted">No suggestions could be generated for this note.</p>
          )}

          {aiStatus === 'done' && !aiHasSuggestions && (
            <p className="muted">
              Nothing to suggest yet — notes under 30 characters are skipped.
            </p>
          )}

          {aiSuggestions?.title && (
            <p className="ai-suggested-title">
              Suggested title: <strong>{aiSuggestions.title}</strong>{' '}
              <button type="button" className="btn btn-ghost" onClick={applySuggestedTitle}>
                Use this title
              </button>
            </p>
          )}

          {aiSuggestions?.tags?.length > 0 && (
            <ul className="chip-list" aria-label="Suggested tags">
              {aiSuggestions.tags.map((tag) => (
                <li className="chip" key={tag}>
                  {tag}
                </li>
              ))}
            </ul>
          )}

          {aiSuggestions?.folder && (
            <p className="muted">
              Suggested folder: <strong>{aiSuggestions.folder}</strong>
            </p>
          )}

          {aiStatus !== 'pending' && (
            <div className="ai-actions">
              {(aiSuggestions?.tags?.length > 0 || aiSuggestions?.folder) && (
                <button type="button" onClick={handleAcceptAi} disabled={aiBusy}>
                  Accept suggestions
                </button>
              )}
              {aiHasSuggestions && (
                <button
                  type="button"
                  className="ghost"
                  onClick={handleDismissAi}
                  disabled={aiBusy}
                >
                  Dismiss
                </button>
              )}
              <button
                type="button"
                className="ghost"
                onClick={handleRefreshAi}
                disabled={aiBusy}
              >
                {aiHasSuggestions ? 'Suggest again' : 'Generate suggestions'}
              </button>
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        message="Your unsaved edits will be lost."
        confirmLabel="Discard"
        onConfirm={() => navigate('/')}
        onCancel={() => setConfirmDiscard(false)}
      />
    </main>
  );
}
