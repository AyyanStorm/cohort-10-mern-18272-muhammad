import { useEffect, useRef, useState } from 'react';

import Highlight from './Highlight.jsx';
import {
  ArchiveIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CheckSquareIcon,
  ClockIcon,
  EditIcon,
  FolderIcon,
  LockIcon,
  MoreHorizontalIcon,
  PinIcon,
  RestoreIcon,
  StarIcon,
  TrashIcon,
} from './Icons.jsx';
import { formatDate, htmlToText } from '../utils/format.js';
import {
  NOTEBOOK_COVERS,
  noteColorStyle,
  tagChipStyle,
} from '../utils/customization.js';

export const NOTE_LONG_PRESS_MS = 500;
const LONG_PRESS_MOVE_TOLERANCE = 10;
const CLICK_SUPPRESS_MS = 1000;

export default function NoteCard({
  note,
  onOpen,
  onPreview,
  onTogglePin,
  onToggleFavorite,
  onArchive,
  onUnarchive,
  onDelete,
  onRestore,
  onPermanentDelete,
  onCreateTask,
  searchTerm = '',
  busy = false,
  selectable = false,
  selected = false,
  onSelect,
  draggable = false,
  dragging = false,
  onDragStart,
  onDragEnd,
  onDropNote,
  onMoveUp,
  onMoveDown,
  onColorChange,
}) {
  const isLocked = Boolean(note.locked);
  const preview = isLocked ? 'Locked note. Unlock it to view the body.' : htmlToText(note.content).slice(0, 140);
  const displayTitle = note.title?.trim() || 'Untitled note';
  const category = note.category || note.folder || '';
  const tags = Array.isArray(note.tags) ? note.tags : [];
  const visibleTags = tags.slice(0, 2);
  const extraTags = tags.length - visibleTags.length;
  const isTrashed = Boolean(note.deleted_at);
  const isArchived = Boolean(note.archived_at);

  const longPressTimer = useRef(null);
  const pressStart = useRef(null);
  const pointerIdRef = useRef(null);
  const suppressClickUntil = useRef(0);

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);

  const actions = [];
  if (isTrashed) {
    if (onRestore) actions.push({ key: 'restore', label: 'Restore', icon: RestoreIcon, run: onRestore });
    if (onPermanentDelete) {
      actions.push({
        key: 'permanent',
        label: 'Delete permanently',
        icon: TrashIcon,
        danger: true,
        run: onPermanentDelete,
      });
    }
  } else if (isArchived) {
    if (onUnarchive) {
      actions.push({ key: 'unarchive', label: 'Restore', icon: RestoreIcon, run: onUnarchive });
    }
    if (onPermanentDelete) {
      actions.push({
        key: 'permanent',
        label: 'Delete permanently',
        icon: TrashIcon,
        danger: true,
        run: onPermanentDelete,
      });
    }
  } else {
    if (onOpen) {
      actions.push({
        key: 'open',
        label: 'Open / Edit',
        icon: EditIcon,
        run: (target) => onOpen(target.id),
      });
    }
    if (onCreateTask) {
      actions.push({
        key: 'task',
        label: 'Create task',
        icon: CheckSquareIcon,
        run: onCreateTask,
      });
    }
    if (onTogglePin) {
      actions.push({
        key: 'pin',
        label: note.pinned ? 'Unpin' : 'Pin',
        icon: PinIcon,
        run: onTogglePin,
      });
    }
    if (onToggleFavorite) {
      actions.push({
        key: 'favorite',
        label: note.favorite ? 'Remove from Favorites' : 'Add to Favorites',
        icon: StarIcon,
        run: onToggleFavorite,
      });
    }
    if (onArchive) {
      actions.push({ key: 'archive', label: 'Archive', icon: ArchiveIcon, run: onArchive });
    }
    if (onMoveUp) {
      actions.push({ key: 'move-up', label: 'Move earlier', icon: ArrowUpIcon, run: onMoveUp });
    }
    if (onMoveDown) {
      actions.push({ key: 'move-down', label: 'Move later', icon: ArrowDownIcon, run: onMoveDown });
    }
    if (onDelete) {
      actions.push({ key: 'delete', label: 'Delete', icon: TrashIcon, danger: true, run: onDelete });
    }
  }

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

  useEffect(() => {
    if (!menuOpen) return undefined;

    const onPointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setMenuOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    panelRef.current?.querySelector('[role="menuitem"]')?.focus();
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  function handlePointerDown(event) {
    if (selectable) return;
    if (!onPreview) return;
    if (event.button !== undefined && event.button !== 0) return;
    if (event.isPrimary === false) return;
    if (
      event.target instanceof Element &&
      event.target.closest('.note-card__menu, button:not(.note-card__body), input, select')
    ) {
      return;
    }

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
    if (selectable) {
      onSelect?.(note.id);
      return;
    }
    if (Date.now() < suppressClickUntil.current) {
      suppressClickUntil.current = 0;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onOpen?.(note.id);
  }

  function handleMenuKeyDown(event) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = Array.from(panelRef.current?.querySelectorAll('[role="menuitem"]') || []);
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement);
    const next =
      event.key === 'ArrowDown'
        ? current < items.length - 1
          ? current + 1
          : 0
        : current > 0
          ? current - 1
          : items.length - 1;
    items[next]?.focus();
  }

  function runAction(action) {
    setMenuOpen(false);
    action.run(note);
  }

  const canOpen = Boolean(onOpen) && !isTrashed;

  return (
    <article
      className={`note-card${note.pinned && !isTrashed && !isArchived ? ' note-card--pinned' : ''}${
        isArchived ? ' note-card--archived' : ''
      }${isTrashed ? ' note-card--trashed' : ''}${
        selectable ? ' note-card--selectable' : ''
      }${selected ? ' note-card--selected' : ''}${dragging ? ' note-card--dragging' : ''}`}
      draggable={draggable}
      style={noteColorStyle(note.color)}
      data-note-color={note.color || undefined}
      onDragStart={(event) => {
        if (!draggable) return;
        event.dataTransfer?.setData('text/plain', String(note.id));
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
        onDragStart?.(note.id);
      }}
      onDragOver={(event) => {
        if (draggable && onDropNote) event.preventDefault();
      }}
      onDrop={(event) => {
        if (!draggable || !onDropNote) return;
        event.preventDefault();
        onDropNote(note.id);
      }}
      onDragEnd={() => onDragEnd?.()}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onPointerLeave={handlePointerEnd}
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="note-card__top">
        {selectable && (
          <label className="note-card__select">
            <input
              type="checkbox"
              checked={selected}
              onChange={() => onSelect?.(note.id)}
              aria-label={`Select ${displayTitle}`}
            />
          </label>
        )}
        <div className="note-card__badges">
          {note.pinned && !isTrashed && !isArchived && (
            <span className="note-card__indicator" title="Pinned">
              <PinIcon size={14} filled />
              <span className="visually-hidden">Pinned</span>
            </span>
          )}
          {note.favorite && !isTrashed && (
            <span className="note-card__indicator" title="Favorite">
              <StarIcon size={14} filled />
              <span className="visually-hidden">Favorite</span>
            </span>
          )}
          {isLocked && (
            <span className="note-card__indicator" title="Locked">
              <LockIcon size={14} />
              <span className="visually-hidden">Locked</span>
            </span>
          )}
          {category && (
            <span className="category-badge" title={`Category: ${category}`}>
              <FolderIcon size={13} />
              <span>
                <Highlight text={category} query={searchTerm} />
              </span>
            </span>
          )}
        </div>

        {actions.length > 0 && (
          <div className="note-card__menu" ref={menuRef}>
            <button
              ref={triggerRef}
              type="button"
              className="note-card__more"
              aria-label={`Actions for ${displayTitle}`}
              title="More actions"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-controls={`note-actions-${note.id}`}
              disabled={busy}
              onClick={(event) => {
                event.stopPropagation();
                setMenuOpen((open) => !open);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setMenuOpen(true);
                } else if (event.key === 'Escape') {
                  setMenuOpen(false);
                }
              }}
            >
              <MoreHorizontalIcon size={18} />
            </button>
            {menuOpen && (
              <div
                ref={panelRef}
                id={`note-actions-${note.id}`}
                className="note-card__menu-panel"
                role="menu"
                aria-label={`Actions for ${displayTitle}`}
                onKeyDown={handleMenuKeyDown}
              >
                {actions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.key}
                      type="button"
                      role="menuitem"
                      className={`note-card__menu-item${action.danger ? ' note-card__menu-item--danger' : ''}`}
                      onClick={() => runAction(action)}
                    >
                      <Icon size={16} />
                      <span>{action.label}</span>
                    </button>
                  );
                })}
                {onColorChange && !isTrashed && !isArchived && (
                  <div className="note-card__color-row" role="group" aria-label="Note colour">
                    <span className="note-card__color-label">Note colour</span>
                    <button
                      type="button"
                      className={`note-card__color-none${
                        !note.color ? ' note-card__color-option--selected' : ''
                      }`}
                      aria-label="No colour"
                      aria-pressed={!note.color}
                      onClick={() => {
                        setMenuOpen(false);
                        onColorChange(note, null);
                      }}
                    >
                      None
                    </button>
                    {NOTEBOOK_COVERS.map((cover) => (
                      <button
                        key={cover.value}
                        type="button"
                        className={`note-card__color-option${
                          note.color === cover.value ? ' note-card__color-option--selected' : ''
                        }`}
                        style={noteColorStyle(cover.value)}
                        aria-label={`${cover.label} colour`}
                        aria-pressed={note.color === cover.value}
                        onClick={() => {
                          setMenuOpen(false);
                          onColorChange(note, cover.value);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {canOpen ? (
        <button
          type="button"
          className="note-card__body"
          onClick={handleOpenClick}
          aria-label={selectable ? `Toggle selection for ${displayTitle}` : `Open ${displayTitle}`}
        >
          <h3>
            <Highlight text={displayTitle} query={searchTerm} />
          </h3>
          <p className="note-card__preview">
            {preview ? <Highlight text={preview} query={searchTerm} /> : 'No content yet'}
          </p>
        </button>
      ) : (
        <div className="note-card__body note-card__body--static">
          <h3>
            <Highlight text={displayTitle} query={searchTerm} />
          </h3>
          <p className="note-card__preview">
            {preview ? <Highlight text={preview} query={searchTerm} /> : 'No content yet'}
          </p>
        </div>
      )}

      <footer className="note-card__footer">
        <span className="note-card__date">
          <ClockIcon size={13} />
          <time dateTime={note.updated_at}>{formatDate(note.updated_at)}</time>
        </span>
        {visibleTags.length > 0 && (
          <span className="note-card__tags" aria-label="Tags">
            {visibleTags.map((tag) => (
              <span
                className="chip chip--note"
                key={tag.id ?? tag.name}
                style={tagChipStyle(tag.color)}
              >
                <Highlight text={tag.name} query={searchTerm} />
              </span>
            ))}
            {extraTags > 0 && (
              <span
                className="chip chip--note chip--more"
                title={tags.map((tag) => tag.name).join(', ')}
              >
                +{extraTags}
              </span>
            )}
          </span>
        )}
      </footer>
    </article>
  );
}
