import { formatDate, htmlToText } from '../utils/format.js';

export default function NoteCard({ note, onOpen, onDelete }) {
  const preview = htmlToText(note.content).slice(0, 140);
  const displayTitle = note.title?.trim() || 'Untitled note';
  const tags = Array.isArray(note.tags) ? note.tags : [];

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
      </button>
      <footer className="note-card__footer">
        <span className="note-card__meta">
          <time dateTime={note.updated_at}>{formatDate(note.updated_at)}</time>
          {tags.map((tag) => (
            <span className="chip chip--note" key={tag.id ?? tag.name}>
              {tag.name}
            </span>
          ))}
          {note.folder && <span className="chip chip--folder">{note.folder}</span>}
        </span>
        <button
          type="button"
          className="note-card__delete"
          aria-label={`Delete ${displayTitle}`}
          onClick={() => onDelete(note)}
        >
          Delete
        </button>
      </footer>
    </article>
  );
}
