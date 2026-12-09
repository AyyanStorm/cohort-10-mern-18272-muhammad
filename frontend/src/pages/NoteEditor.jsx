import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from 'react-router-dom';

import { createNote, getNote, updateNote } from '../api/notes.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import FullPageLoader from '../components/FullPageLoader.jsx';
import RichTextEditor from '../components/RichTextEditor.jsx';
import { getErrorMessage } from '../utils/errors.js';

export default function NoteEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const noteId = Number(id);
  const isEditing = Boolean(id);

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (!isEditing) return undefined;

    let active = true;

    getNote(noteId)
      .then((note) => {
        if (!active) return;
        setTitle(note.title);
        setContent(note.content || '');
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

  function markDirty() {
    setDirty(true);
  }

  async function handleSave(event) {
    event.preventDefault();
    if (!title.trim()) {
      setError('A title is required');
      return;
    }

    setSaving(true);
    setError('');
    try {
      if (isEditing) {
        await updateNote(noteId, { title: title.trim(), content });
      } else {
        await createNote({ title: title.trim(), content });
      }
      toast.success('Note saved');
      navigate('/', { replace: true });
    } catch (err) {
      const message = getErrorMessage(err, 'Could not save the note');
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  }

  function handleCancel() {
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    navigate('/');
  }

  if (loading) {
    return <FullPageLoader label="Loading note…" />;
  }

  return (
    <main className="shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">{isEditing ? 'Edit note' : 'New note'}</p>
          <h1>{isEditing ? 'Edit your note' : 'Write a note'}</h1>
        </div>
      </header>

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
            markDirty();
          }}
          required
        />

        <label>Content</label>
        <RichTextEditor
          key={id || 'new'}
          initialContent={content}
          onChange={(html) => {
            setContent(html);
            markDirty();
          }}
        />

        <div className="editor-actions">
          <button type="submit" disabled={saving}>
            {saving ? 'Saving…' : 'Save note'}
          </button>
          <button type="button" className="ghost" onClick={handleCancel}>
            Cancel
          </button>
        </div>
      </form>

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
