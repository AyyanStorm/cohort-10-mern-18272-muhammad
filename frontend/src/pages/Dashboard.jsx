import { useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { deleteNote } from '../api/notes.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import NoteCard from '../components/NoteCard.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useNotes } from '../hooks/useNotes.js';
import { getErrorMessage } from '../utils/errors.js';

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { notes, loading, error, setNotes, reload } = useNotes();
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const countLabel = useMemo(() => {
    if (notes.length === 0) return 'No notes yet';
    return notes.length === 1 ? '1 note' : `${notes.length} notes`;
  }, [notes.length]);

  async function handleLogout() {
    await logout();
    toast.success('Logged out');
    navigate('/login', { replace: true });
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    const snapshot = notes;
    setNotes((current) => current.filter((note) => note.id !== pendingDelete.id));

    try {
      await deleteNote(pendingDelete.id);
      toast.success('Note deleted');
      setPendingDelete(null);
    } catch (err) {
      setNotes(snapshot);
      toast.error(getErrorMessage(err, 'Could not delete the note'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Notes</p>
          <h1>Your notes</h1>
          <p className="muted">Private to {user?.email}</p>
        </div>
        <div className="header-actions">
          <button type="button" onClick={() => navigate('/notes/new')}>
            New note
          </button>
          <button type="button" className="ghost" onClick={handleLogout}>
            Log out
          </button>
        </div>
      </header>

      <section className="card list-panel">
        <div className="list-panel__header">
          <h2>{countLabel}</h2>
          <button type="button" className="ghost" onClick={reload} disabled={loading}>
            Refresh
          </button>
        </div>

        {loading && <p className="muted">Loading notes…</p>}
        {!loading && error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}

        {!loading && !error && notes.length === 0 && (
          <div className="empty-state">
            <p>Your notebook is empty.</p>
            <button type="button" onClick={() => navigate('/notes/new')}>
              Write your first note
            </button>
          </div>
        )}

        <div className="notes-grid">
          {notes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              onOpen={(id) => navigate(`/notes/${id}`)}
              onDelete={setPendingDelete}
            />
          ))}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete this note?"
        message={pendingDelete ? `“${pendingDelete.title}” will be permanently removed.` : ''}
        confirmLabel={deleting ? 'Deleting…' : 'Delete'}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </main>
  );
}
