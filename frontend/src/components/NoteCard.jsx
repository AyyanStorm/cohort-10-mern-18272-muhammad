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
        {note.folder && (
          <span className="chip chip--folder" aria-label={`Folder ${note.folder}`}>
            {note.folder}
          </span>
        )}
        <p className="note-card__preview">{preview || 'No content yet'}</p>
        <time dateTime={note.updated_at}>{formatDate(note.updated_at)}</time>
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label={`Delete ${displayTitle}`}
        onClick={() => onDelete(note)}
      >
        Delete
      </button>
    </article>
  );
}
