import { useState } from 'react';

import { lockNote } from '../api/notes.js';
import Modal from './Modal.jsx';
import { CloseIcon, LockIcon } from './Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';

export default function LockNoteDialog({ open, noteId, onClose, onLocked }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (password.length < 4) {
      setError('Use at least 4 characters for the note password.');
      return;
    }
    if (password !== confirm) {
      setError('The passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const note = await lockNote(noteId, password);
      onLocked?.(note);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not lock this note.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      titleId="lock-note-title"
      onClose={onClose}
      initialFocusSelector="#lock-note-password"
      className="small-dialog"
    >
      <div className="modal-header">
        <h2 id="lock-note-title">
          <LockIcon size={19} /> Lock note
        </h2>
        <button type="button" className="modal-close" aria-label="Close lock dialog" onClick={onClose}>
          <CloseIcon size={18} />
        </button>
      </div>
      <p className="muted">
        The note body is hidden and editing is blocked until you enter this password. This is a
        password lock inside MemoSpace, not end-to-end encryption. Choose something you have not
        used elsewhere.
      </p>
      <form className="dialog-form" onSubmit={handleSubmit} noValidate>
        <label htmlFor="lock-note-password">Note password</label>
        <input
          id="lock-note-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          maxLength={100}
          required
        />
        <label htmlFor="lock-note-confirm">Confirm password</label>
        <input
          id="lock-note-confirm"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          maxLength={100}
          required
        />
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <button type="submit" disabled={busy}>
            {busy ? 'Locking…' : 'Lock note'}
          </button>
          <button type="button" className="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </button>
        </div>
      </form>
    </Modal>
  );
}
