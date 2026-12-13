import { formatDate, htmlToText } from '../utils/format.js';

export default function NoteCard({ note, onOpen, onDelete }) {
  const preview = htmlToText(note.content).slice(0, 140);
  const displayTitle = note.title?.trim() || 'Untitled note';

  return (
    <article className="note-card">
      <button
        type="button"
        className="note-card__body"
        onClick={() => onOpen(note.id)}
        aria-label={`Open ${displayTitle}`}
      >
        <h3>{displayTitle}</h3>
        <p className="note-card__preview">{preview || 'No content yet'}</p>
        <span className="note-card__meta">
          <time dateTime={note.updated_at}>{formatDate(note.updated_at)}</time>
          {note.folder && <span className="chip chip--folder">{note.folder}</span>}
        </span>
      </button>
      <button
        type="button"
        className="note-card__delete"
        aria-label={`Delete ${displayTitle}`}
        onClick={() => onDelete(note)}
      >
        Delete
      </button>
    </article>
  );
}
