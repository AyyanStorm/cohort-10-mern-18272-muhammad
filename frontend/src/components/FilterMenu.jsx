import { useEffect, useRef, useState } from 'react';

function FilterIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 5h18l-7 8v5l-4 2v-7L3 5Z" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

export default function FilterMenu({
  sort,
  onSortChange,
  from,
  onFromChange,
  to,
  onToChange,
  onOpenChange,
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const activeCount = [sort !== 'newest', Boolean(from), Boolean(to)].filter(Boolean).length;

  useEffect(() => {
    if (!open) return undefined;

    menuRef.current?.querySelector('.filter-menu__panel')?.focus();

    const onPointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function toggleMenu() {
    const next = !open;
    setOpen(next);
    onOpenChange?.(next);
  }

  function closeMenu() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  function clearFilters() {
    onSortChange('newest');
    onFromChange('');
    onToChange('');
  }

  return (
    <div className="filter-menu" ref={menuRef}>
      <button
        ref={triggerRef}
        type="button"
        className="filter-menu__trigger"
        aria-label="Filters and sort"
        title="Filters and sort"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="filter-menu"
        onClick={toggleMenu}
      >
        <FilterIcon />
        {activeCount > 0 && (
          <span className="filter-menu__badge" aria-hidden="true">
            {activeCount}
          </span>
        )}
      </button>

      {open && (
        <div
          id="filter-menu"
          className="filter-menu__panel"
          role="dialog"
          aria-label="Filters and sort"
          tabIndex={-1}
        >
          <div className="filter-menu__head">
            <span className="filter-menu__heading">Filters &amp; sort</span>
            <button
              type="button"
              className="filter-menu__close"
              aria-label="Close filters"
              onClick={closeMenu}
            >
              <CloseIcon />
            </button>
          </div>

          <div className="filter-menu__field">
            <label htmlFor="notes-sort">Sort</label>
            <select
              id="notes-sort"
              value={sort}
              onChange={(event) => onSortChange(event.target.value)}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="updated">Recently updated</option>
              <option value="title">Title A–Z</option>
            </select>
          </div>

          <div className="filter-menu__field">
            <label htmlFor="notes-from">From</label>
            <input
              id="notes-from"
              type="date"
              value={from}
              onChange={(event) => onFromChange(event.target.value)}
            />
          </div>

          <div className="filter-menu__field">
            <label htmlFor="notes-to">To</label>
            <input
              id="notes-to"
              type="date"
              value={to}
              onChange={(event) => onToChange(event.target.value)}
            />
          </div>

          {activeCount > 0 && (
            <button type="button" className="ghost filter-menu__clear" onClick={clearFilters}>
              Clear filters
            </button>
          )}
        </div>
      )}
    </div>
  );
}
