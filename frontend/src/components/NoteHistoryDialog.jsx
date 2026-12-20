import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import { listNoteVersions, restoreNoteVersion } from '../api/notes.js';
import Modal from './Modal.jsx';
import { CloseIcon, ClockIcon } from './Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { formatDate, htmlToText } from '../utils/format.js';

function snippet(html) {
  const text = htmlToText(html || '').replace(/\s+/g, ' ').trim();
  if (!text) return 'No body text';
  return text.length > 180 ? `${text.slice(0, 180)}…` : text;
}

export default function NoteHistoryDialog({ open, noteId, onClose, onRestored }) {
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [restoringId, setRestoringId] = useState(null);

  useEffect(() => {
    if (!open || !noteId) return undefined;
    let active = true;
    listNoteVersions(noteId)
      .then((rows) => {
        if (!active) return;
        setVersions(rows);
      })
      .catch((err) => {
        if (!active) return;
        setError(getErrorMessage(err, 'Could not load version history.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, noteId]);

  async function handleRestore(version) {
    setRestoringId(version.id);
    setError('');
    try {
      const note = await restoreNoteVersion(noteId, version.id);
      toast.success('Version restored');
      onRestored?.(note);
      onClose?.();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not restore this version.'));
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <Modal
      open={open}
      titleId="note-history-title"
      onClose={onClose}
      initialFocusSelector=".modal-close"
      className="note-history-modal"
    >
      <div className="modal-header">
        <h2 id="note-history-title">
          <ClockIcon size={20} /> Version history
        </h2>
        <button type="button" className="modal-close" aria-label="Close history" onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </div>
      <p className="muted">
        Earlier saves of this note. Restoring keeps the current version in history too.
      </p>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p className="muted">Loading history…</p>
      ) : versions.length === 0 ? (
        <p className="muted">
          No earlier versions yet. History entries appear after you edit and save this note.
        </p>
      ) : (
        <ul className="version-list" aria-label="Note versions">
          {versions.map((version) => (
            <li key={version.id} className="version-item">
              <div className="version-item__body">
                <p className="version-item__title">{version.title || 'Untitled note'}</p>
                <p className="version-item__meta">
                  <time dateTime={version.createdAt}>{formatDate(version.createdAt)}</time>
                </p>
                <p className="version-item__snippet">{snippet(version.content)}</p>
              </div>
              <button
                type="button"
                className="ghost"
                disabled={restoringId !== null}
                onClick={() => handleRestore(version)}
              >
                {restoringId === version.id ? 'Restoring…' : 'Restore'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
