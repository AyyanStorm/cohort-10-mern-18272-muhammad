import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';

import Modal from './Modal.jsx';
import { formatDate, htmlToText } from '../utils/format.js';
import { renderEquationsInHtml } from '../utils/equations.js';
import { sanitizePreviewHtml } from '../utils/noteHtml.js';
import { tagChipStyle } from '../utils/customization.js';

function CloseIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

/**
 * Long-press preview for a note. The backdrop is blurred by the shared Modal;
 * tapping outside closes it, while tapping anywhere on the preview navigates
 * to the note through the wrapping Link (except for trashed notes, which are
 * preview-only until restored).
 */
export default function NotePreview({
  note,
  open,
  onClose,
  openingPointerId = null,
  canOpen = true,
}) {
  const displayTitle = note?.title?.trim() || 'Untitled note';
  const tags = Array.isArray(note?.tags) ? note.tags : [];
  const category = note?.category || note?.folder || '';
  const hasText = Boolean(htmlToText(note?.content));
  const cleanContent = sanitizePreviewHtml(note?.content || '');
  const renderedContent = useMemo(
    () => renderEquationsInHtml(cleanContent),
    [cleanContent],
  );

  // A long press opens this dialog while the finger is still down. When that
  // finger lifts, mobile browsers fire a compatibility click on whatever is
  // now under it (the preview), which would immediately open the note. Swallow
  // that one click on release of the opening pointer; later taps work normally.
  useEffect(() => {
    if (!open || openingPointerId === null || openingPointerId === undefined) return undefined;
    let disarmTimer = null;
    const swallowClick = (event) => {
      event.preventDefault();
      event.stopPropagation();
      cleanup();
    };
    const cleanup = () => {
      window.removeEventListener('click', swallowClick, true);
      if (disarmTimer !== null) clearTimeout(disarmTimer);
      disarmTimer = null;
    };
    const onPointerUp = (event) => {
      if (event.pointerId !== openingPointerId) return;
      document.removeEventListener('pointerup', onPointerUp, true);
      window.addEventListener('click', swallowClick, true);
      disarmTimer = setTimeout(cleanup, 300);
    };
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('pointercancel', cleanup, true);
    return () => {
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', cleanup, true);
      cleanup();
    };
  }, [open, openingPointerId]);

  const content = (
    <>
      <h2 id="note-preview-title">{displayTitle}</h2>
      <div className="note-preview__meta">
        {note?.updated_at && (
          <time dateTime={note.updated_at}>{formatDate(note.updated_at)}</time>
        )}
        {tags.map((tag) => (
          <span
            className="chip chip--note"
            key={tag.id ?? tag.name}
            style={tagChipStyle(tag.color)}
          >
            {tag.name}
          </span>
        ))}
        {category && <span className="chip chip--folder">{category}</span>}
      </div>
      {cleanContent ? (
        <div
          className="note-preview__content"
          // Sanitized locally by sanitizePreviewHtml and by the backend on save.
          dangerouslySetInnerHTML={{ __html: renderedContent }}
        />
      ) : (
        <p className="note-preview__empty muted">
          {hasText ? 'Nothing to preview yet.' : 'This note is empty.'}
        </p>
      )}
      <span className="note-preview__hint">
        {canOpen ? (
          <>
            Tap the note to open <span aria-hidden="true">·</span> Tap outside to close
          </>
        ) : (
          'Tap outside to close'
        )}
      </span>
    </>
  );

  return (
    <Modal
      open={open && Boolean(note)}
      titleId="note-preview-title"
      onClose={onClose}
      initialFocusSelector=".note-preview"
      className="note-preview-dialog"
    >
      {note && (
        <div className="note-preview-shell">
          <div className="note-preview-shell__bar">
            <span className="note-preview-shell__eyebrow">Preview</span>
            <button
              type="button"
              className="profile-dialog__close note-preview__close"
              aria-label="Close preview"
              onClick={onClose}
            >
              <CloseIcon />
            </button>
          </div>
          {canOpen ? (
            <Link to={`/notes/${note.id}`} className="note-preview" onClick={onClose}>
              {content}
            </Link>
          ) : (
            <div className="note-preview note-preview--static" tabIndex={-1}>
              {content}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
