import { useEffect, useRef } from 'react';

import { formatDate, htmlToText } from '../utils/format.js';

export const NOTE_LONG_PRESS_MS = 500;
const LONG_PRESS_MOVE_TOLERANCE = 10;
const CLICK_SUPPRESS_MS = 1000;

export default function NoteCard({ note, onOpen, onDelete, onPreview }) {
  const preview = htmlToText(note.content).slice(0, 140);
  const displayTitle = note.title?.trim() || 'Untitled note';
  const tags = Array.isArray(note.tags) ? note.tags : [];
  const longPressTimer = useRef(null);
  const pressStart = useRef(null);
  const pointerIdRef = useRef(null);
  const suppressClickUntil = useRef(0);

  const clearLongPress = () => {
    if (longPressTimer.current !== null) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    pressStart.current = null;
    pointerIdRef.current = null;
  };

  useEffect(
    () => () => {
      if (longPressTimer.current !== null) clearTimeout(longPressTimer.current);
    },
    [],
  );

  function handlePointerDown(event) {
    if (!onPreview) return;
    if (event.button !== undefined && event.button !== 0) return;
    if (event.isPrimary === false) return;
    if (event.target instanceof Element && event.target.closest('.note-card__delete')) return;

    clearLongPress();
    pressStart.current = { x: event.clientX, y: event.clientY };
    pointerIdRef.current = event.pointerId;
    longPressTimer.current = setTimeout(() => {
      const pointerId = pointerIdRef.current;
      longPressTimer.current = null;
      pressStart.current = null;
      pointerIdRef.current = null;
      // A click for this press may still arrive when the finger lifts; swallow
      // it so the preview stays open instead of navigating to the note.
      suppressClickUntil.current = Date.now() + CLICK_SUPPRESS_MS;
      onPreview(note, { pointerId });
    }, NOTE_LONG_PRESS_MS);
  }

  function handlePointerMove(event) {
    if (!pressStart.current || longPressTimer.current === null) return;
    if (pointerIdRef.current !== null && event.pointerId !== pointerIdRef.current) return;
    const dx = event.clientX - pressStart.current.x;
    const dy = event.clientY - pressStart.current.y;
    if (Math.hypot(dx, dy) > LONG_PRESS_MOVE_TOLERANCE) clearLongPress();
  }

  function handlePointerEnd(event) {
    if (
      pointerIdRef.current !== null &&
      event.pointerId !== undefined &&
      event.pointerId !== pointerIdRef.current
    ) {
      return;
    }
    clearLongPress();
  }

  function handleOpenClick(event) {
    if (Date.now() < suppressClickUntil.current) {
      suppressClickUntil.current = 0;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onOpen(note.id);
  }

  return (
    <article
      className="note-card"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      onContextMenu={(event) => event.preventDefault()}
    >
      <button
        type="button"
        className="note-card__body"
        onClick={handleOpenClick}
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
