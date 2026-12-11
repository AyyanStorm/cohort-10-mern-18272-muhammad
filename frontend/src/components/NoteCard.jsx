import { formatDate, htmlToText } from '../utils/format.js';

export default function NoteCard({ note, onOpen, onDelete }) {
  const preview = htmlToText(note.content).slice(0, 140);

  return (
    <article className="note-card">
      <button
        type="button"
        className="note-card__body"
        onClick={() => onOpen(note.id)}
        aria-label={`Open ${note.title}`}
      >
        <h3>{note.title}</h3>
        <p className="note-card__preview">{preview || 'No content yet'}</p>
        <time dateTime={note.updated_at}>{formatDate(note.updated_at)}</time>
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label={`Delete ${note.title}`}
        onClick={() => onDelete(note)}
      >
        Delete
      </button>
    </article>
  );
}
