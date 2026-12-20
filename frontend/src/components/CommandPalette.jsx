import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { listNotes } from '../api/notes.js';
import { CloseIcon, FileTextIcon, PlusIcon, SearchIcon } from './Icons.jsx';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function optionId(id) {
  return `command-option-${String(id).replace(/[^a-zA-Z0-9_-]/g, '-')}`;
}

/**
 * Global command palette: local actions plus debounced live note search.
 * The palette owns keyboard navigation; the host supplies the command list.
 */
export default function CommandPalette({ commands, onClose, onCreateNote, onOpenNote }) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [noteResults, setNoteResults] = useState([]);
  const [notesForQuery, setNotesForQuery] = useState('');
  const inputRef = useRef(null);
  const dialogRef = useRef(null);
  const optionRefs = useRef(new Map());
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    inputRef.current?.focus();

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current?.();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const items = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE));
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      if (
        previousFocus &&
        document.contains(previousFocus) &&
        typeof previousFocus.focus === 'function'
      ) {
        previousFocus.focus();
      }
    };
  }, []);

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (!trimmedQuery) return undefined;
    let cancelled = false;
    const timer = setTimeout(() => {
      listNotes({ search: trimmedQuery, limit: 6 })
        .then((data) => {
          if (cancelled) return;
          const rows = Array.isArray(data?.notes) ? data.notes : [];
          setNoteResults(rows);
          setNotesForQuery(trimmedQuery);
        })
        .catch(() => {
          if (cancelled) return;
          setNoteResults([]);
          setNotesForQuery(trimmedQuery);
        });
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [trimmedQuery]);

  const needle = trimmedQuery.toLowerCase();
  const staticMatches = commands.filter((command) => {
    if (!needle) return true;
    if (command.label.toLowerCase().includes(needle)) return true;
    return (command.keywords ?? []).some((keyword) => keyword.toLowerCase().includes(needle));
  });

  const options = [];
  if (trimmedQuery) {
    options.push({
      id: 'create-note-from-query',
      group: 'Create',
      label: `Create note “${trimmedQuery}”`,
      hint: 'Opens quick add with this title',
      icon: <PlusIcon size={17} />,
      run: () => onCreateNote(trimmedQuery),
    });
  }
  for (const command of staticMatches) options.push(command);
  if (trimmedQuery) {
    for (const note of noteResults) {
      options.push({
        id: `note-${note.id}`,
        group: 'Notes',
        label: note.title || 'Untitled note',
        hint: note.folder || note.category || 'Note',
        icon: <FileTextIcon size={17} />,
        run: () => onOpenNote(note),
      });
    }
  }

  const groups = [];
  let runningIndex = 0;
  for (const option of options) {
    const indexed = { ...option, index: runningIndex };
    runningIndex += 1;
    const last = groups[groups.length - 1];
    if (!last || last.group !== option.group) {
      groups.push({ group: option.group, items: [indexed] });
    } else {
      last.items.push(indexed);
    }
  }

  const safeIndex =
    options.length === 0 ? -1 : Math.max(0, Math.min(activeIndex, options.length - 1));
  const activeOption = safeIndex >= 0 ? options[safeIndex] : null;
  const searchingNotes = Boolean(trimmedQuery) && notesForQuery !== trimmedQuery;

  useEffect(() => {
    if (!activeOption) return;
    const node = optionRefs.current.get(activeOption.id);
    node?.scrollIntoView?.({ block: 'nearest' });
  }, [activeOption]);

  function execute(option) {
    if (!option) return;
    option.run();
    onCloseRef.current?.();
  }

  function handleInputKeyDown(event) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (options.length > 0) {
        setActiveIndex((safeIndex + 1) % options.length);
      }
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (options.length > 0) {
        setActiveIndex((safeIndex - 1 + options.length) % options.length);
      }
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      execute(activeOption);
    }
  }

  function handleQueryChange(event) {
    setQuery(event.target.value);
    setActiveIndex(0);
  }

  return createPortal(
    <div
      className="modal-backdrop modal-backdrop--blur command-palette-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onCloseRef.current?.();
      }}
    >
      <div
        ref={dialogRef}
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label="Command palette"
        tabIndex={-1}
      >
        <div className="command-palette__search">
          <SearchIcon size={19} aria-hidden="true" />
          <input
            ref={inputRef}
            id="command-palette-input"
            type="text"
            role="combobox"
            aria-label="Search commands and notes"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls="command-palette-listbox"
            aria-activedescendant={activeOption ? optionId(activeOption.id) : undefined}
            placeholder="Type a command or search notes…"
            value={query}
            onChange={handleQueryChange}
            onKeyDown={handleInputKeyDown}
            autoComplete="off"
            spellCheck="false"
            maxLength={200}
          />
          <button
            type="button"
            className="command-palette__close"
            aria-label="Close command palette"
            onClick={() => onCloseRef.current?.()}
          >
            <CloseIcon size={17} />
          </button>
        </div>

        <div
          id="command-palette-listbox"
          className="command-palette__list"
          role="listbox"
          aria-label="Commands and notes"
        >
          {searchingNotes && (
            <p className="command-palette__status" role="status">
              Searching notes…
            </p>
          )}
          {groups.map((group) => (
            <div className="command-palette__group" role="presentation" key={group.group}>
              <p className="command-palette__group-label" aria-hidden="true">
                {group.group}
              </p>
              {group.items.map((option) => {
                const isActive = option.index === safeIndex;
                return (
                  <div
                    key={option.id}
                    id={optionId(option.id)}
                    ref={(node) => {
                      if (node) optionRefs.current.set(option.id, node);
                      else optionRefs.current.delete(option.id);
                    }}
                    role="option"
                    aria-selected={isActive}
                    className={`command-palette__option${isActive ? ' is-active' : ''}`}
                    onMouseEnter={() => setActiveIndex(option.index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => execute(option)}
                  >
                    <span className="command-palette__icon" aria-hidden="true">
                      {option.icon}
                    </span>
                    <span className="command-palette__copy">
                      <span className="command-palette__label">{option.label}</span>
                      {option.hint && (
                        <span className="command-palette__hint">{option.hint}</span>
                      )}
                    </span>
                    {option.shortcut && (
                      <span className="command-palette__shortcut">{option.shortcut}</span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          {!searchingNotes && options.length === 0 && (
            <p className="command-palette__empty">
              No commands or notes match “{trimmedQuery}”.
            </p>
          )}
        </div>

        <div className="command-palette__footer">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> navigate
          </span>
          <span>
            <kbd>↵</kbd> open
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
        </div>
        <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
          {options.length} {options.length === 1 ? 'result' : 'results'}
        </div>
      </div>
    </div>,
    document.body,
  );
}
