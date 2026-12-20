import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';

import { deleteNoteAttachment, listNoteAttachments, uploadNoteFile } from '../api/notes.js';
import { DownloadIcon, FileTextIcon, TrashIcon } from './Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';

const ACCEPT =
  '.pdf,.docx,.xlsx,.pptx,.zip,.txt,.csv,.md,.json,.mp3,.m4a,.mp4,image/jpeg,image/png,image/webp';

function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function NoteAttachments({ noteId }) {
  const [attachments, setAttachments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState('');
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!noteId) return undefined;
    let active = true;
    listNoteAttachments(noteId)
      .then((rows) => {
        if (active) setAttachments(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        // Attachment list is optional; the note itself still works.
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [noteId]);

  async function handleFileChange(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const attachment = await uploadNoteFile(noteId, file);
      setAttachments((rows) => [attachment, ...rows]);
      toast.success('File uploaded');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not upload this file.'));
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(attachment) {
    setDeletingId(attachment.id);
    setError('');
    try {
      await deleteNoteAttachment(noteId, attachment.id);
      setAttachments((rows) => rows.filter((row) => row.id !== attachment.id));
      toast.success('File removed');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not remove this file.'));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="card note-attachments" aria-label="Attachments">
      <div className="note-attachments__header">
        <div>
          <p className="eyebrow">Attachments</p>
          <p className="muted note-attachments__hint">
            PDF, Office, text, audio, video or images — up to 15 MB each.
          </p>
        </div>
        <button
          type="button"
          className="ghost"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          {uploading ? 'Uploading…' : 'Add file'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          className="visually-hidden"
          aria-label="Choose file to upload"
          accept={ACCEPT}
          onChange={handleFileChange}
        />
      </div>

      {error && (
        <p className="alert" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <p className="muted">Loading files…</p>
      ) : attachments.length === 0 ? (
        <p className="muted">No files attached yet.</p>
      ) : (
        <ul className="note-attachments__list">
          {attachments.map((attachment) => (
            <li key={attachment.id} className="note-attachment">
              <FileTextIcon size={18} />
              <div className="note-attachment__meta">
                <strong>{attachment.name || `Attachment ${attachment.id}`}</strong>
                <span className="muted">
                  {attachment.category} · {formatSize(attachment.sizeBytes)}
                </span>
              </div>
              <a
                className="note-attachment__download"
                href={attachment.url}
                download={attachment.name || undefined}
                aria-label={`Download ${attachment.name || `attachment ${attachment.id}`}`}
              >
                <DownloadIcon size={16} />
              </a>
              <button
                type="button"
                className="ghost note-attachment__delete"
                aria-label={`Delete ${attachment.name || `attachment ${attachment.id}`}`}
                disabled={deletingId !== null}
                onClick={() => handleDelete(attachment)}
              >
                {deletingId === attachment.id ? 'Removing…' : <TrashIcon size={16} />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
