import { useEffect, useMemo, useRef, useState } from 'react';

import {
  CheckIcon,
  CheckSquareIcon,
  ChevronDownIcon,
  CloseIcon,
  FilterIcon,
  GridIcon,
  ListIcon,
  SortIcon,
} from './Icons.jsx';
import { folderOptionList } from '../utils/folders.js';

export const SORT_OPTIONS = [
  { value: 'updated', label: 'Recently updated' },
  { value: 'newest', label: 'Recently created' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'title', label: 'Title A–Z' },
  { value: 'title_desc', label: 'Title Z–A' },
];

export const SORT_LABELS = Object.fromEntries(SORT_OPTIONS.map((item) => [item.value, item.label]));

export const SORT_SHORT_LABELS = {
  updated: 'Updated',
  newest: 'Newest',
  oldest: 'Oldest',
  title: 'A–Z',
  title_desc: 'Z–A',
};

const EMPTY_DRAFT = {
  status: 'all',
  categoryId: '',
  tagId: '',
  from: '',
  to: '',
};

export default function NotesToolbar({
  countLabel,
  sectionLabel,
  sort,
  onSortChange,
  filters,
  categories = [],
  tags = [],
  statusDisabled = false,
  onApplyFilters,
  onClearAll,
  view,
  onViewChange,
  onOpenChange,
  selectionMode = false,
  onToggleSelectionMode,
}) {
  const [panel, setPanel] = useState(null);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const rootRef = useRef(null);
  const sortTriggerRef = useRef(null);
  const filterTriggerRef = useRef(null);
  const sortPanelRef = useRef(null);
  const filterPanelRef = useRef(null);

  const activeFilterCount = [
    filters.status && filters.status !== 'all',
    Boolean(filters.categoryId),
    Boolean(filters.tagId),
    Boolean(filters.from),
    Boolean(filters.to),
  ].filter(Boolean).length;

  const categoryOptions = useMemo(
    () => folderOptionList(categories, { includeAll: true }),
    [categories],
  );

  useEffect(() => {
    onOpenChange?.(Boolean(panel));
  }, [panel, onOpenChange]);

  useEffect(() => {
    if (!panel) return undefined;

    const onPointerDown = (event) => {
      if (!rootRef.current?.contains(event.target)) setPanel(null);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        const trigger = panel === 'sort' ? sortTriggerRef.current : filterTriggerRef.current;
        setPanel(null);
        trigger?.focus();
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
  }, [panel]);

  useEffect(() => {
    if (panel === 'sort') {
      sortPanelRef.current?.querySelector('[role="option"]')?.focus();
    }
    if (panel === 'filter') {
      filterPanelRef.current?.focus();
    }
  }, [panel]);

  function closePanel({ restoreFocus = false } = {}) {
    const trigger = panel === 'sort' ? sortTriggerRef.current : filterTriggerRef.current;
    setPanel(null);
    if (restoreFocus) trigger?.focus();
  }

  function toggleSort() {
    setPanel((current) => (current === 'sort' ? null : 'sort'));
  }

  function toggleFilter() {
    if (panel !== 'filter') {
      setDraft({
        status: filters.status ?? 'all',
        categoryId: filters.categoryId ? String(filters.categoryId) : '',
        tagId: filters.tagId ? String(filters.tagId) : '',
        from: filters.from ?? '',
        to: filters.to ?? '',
      });
    }
    setPanel((current) => (current === 'filter' ? null : 'filter'));
  }

  function chooseSort(value) {
    onSortChange(value);
    closePanel({ restoreFocus: true });
  }

  function handleSortKeyDown(event) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = Array.from(sortPanelRef.current?.querySelectorAll('[role="option"]') || []);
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

  function applyFilters(event) {
    event.preventDefault();
    onApplyFilters({
      status: statusDisabled ? 'all' : draft.status,
      categoryId: draft.categoryId ? Number(draft.categoryId) : null,
      tagId: draft.tagId ? Number(draft.tagId) : null,
      from: draft.from,
      to: draft.to,
    });
    closePanel({ restoreFocus: true });
  }

  function clearAll() {
    onClearAll();
    closePanel({ restoreFocus: true });
  }

  return (
    <section className="notes-toolbar" aria-label="Notes toolbar" ref={rootRef}>
      <div className="notes-toolbar__info">
        <h2 className="notes-toolbar__count">{countLabel}</h2>
        {sectionLabel && <span className="notes-toolbar__section">{sectionLabel}</span>}
      </div>

      <div className="notes-toolbar__actions">
        {onToggleSelectionMode && (
          <button
            type="button"
            className={`toolbar-control toolbar-control--select${
              selectionMode ? ' toolbar-control--active' : ''
            }`}
            aria-label={selectionMode ? 'Done selecting notes' : 'Select notes'}
            aria-pressed={selectionMode}
            title={selectionMode ? 'Done selecting' : 'Select notes'}
            onClick={() => {
              setPanel(null);
              onToggleSelectionMode();
            }}
          >
            <CheckSquareIcon size={17} />
            <span className="toolbar-control__label">{selectionMode ? 'Done' : 'Select'}</span>
          </button>
        )}

        <div className="toolbar-menu">
          <button
            ref={sortTriggerRef}
            type="button"
            className="toolbar-control toolbar-control--sort"
            aria-haspopup="listbox"
            aria-expanded={panel === 'sort'}
            aria-controls="sort-options"
            aria-label={`Sort notes (${SORT_LABELS[sort] ?? SORT_LABELS.updated})`}
            title="Sort notes"
            onClick={toggleSort}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setPanel('sort');
              }
            }}
          >
            <SortIcon size={17} />
            <span className="toolbar-control__label">
              {SORT_LABELS[sort] ?? SORT_LABELS.updated}
            </span>
            <span className="toolbar-control__label toolbar-control__label--short">
              {SORT_SHORT_LABELS[sort] ?? SORT_SHORT_LABELS.updated}
            </span>
            <ChevronDownIcon size={15} className="toolbar-control__chevron" />
          </button>

          {panel === 'sort' && (
            <div
              ref={sortPanelRef}
              id="sort-options"
              className="toolbar-popover toolbar-popover--sort"
              role="listbox"
              aria-label="Sort notes"
              tabIndex={-1}
              onKeyDown={handleSortKeyDown}
            >
              {SORT_OPTIONS.map((option) => {
                const selected = option.value === sort;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`toolbar-option${selected ? ' toolbar-option--selected' : ''}`}
                    onClick={() => chooseSort(option.value)}
                  >
                    <span>{option.label}</span>
                    {selected && <CheckIcon size={16} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="toolbar-menu">
          <button
            ref={filterTriggerRef}
            type="button"
            className={`toolbar-control toolbar-control--filter${
              activeFilterCount > 0 ? ' toolbar-control--active' : ''
            }`}
            aria-haspopup="dialog"
            aria-expanded={panel === 'filter'}
            aria-controls="notes-filter-panel"
            aria-label="Filter notes"
            title="Filter notes"
            onClick={toggleFilter}
          >
            <FilterIcon size={17} />
            <span className="toolbar-control__label">Filter</span>
            {activeFilterCount > 0 && (
              <span className="toolbar-control__badge" aria-hidden="true">
                {activeFilterCount}
              </span>
            )}
          </button>

          {panel === 'filter' && (
            <>
              <div
                className="toolbar-popover-backdrop"
                aria-hidden="true"
                onClick={() => closePanel()}
              />
              <form
                ref={filterPanelRef}
                id="notes-filter-panel"
                className="toolbar-popover toolbar-popover--filter"
                role="dialog"
                aria-label="Filters"
                tabIndex={-1}
                onSubmit={applyFilters}
              >
                <div className="toolbar-popover__head">
                  <span className="toolbar-popover__title">Filters</span>
                  <button
                    type="button"
                    className="toolbar-popover__close"
                    aria-label="Close filters"
                    onClick={() => closePanel({ restoreFocus: true })}
                  >
                    <CloseIcon size={18} />
                  </button>
                </div>

                <div className="filter-field">
                  <label htmlFor="filter-status">Status</label>
                  <select
                    id="filter-status"
                    value={statusDisabled ? 'all' : draft.status}
                    disabled={statusDisabled}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, status: event.target.value }))
                    }
                  >
                    <option value="all">All Notes</option>
                    <option value="pinned">Pinned</option>
                    <option value="favorites">Favorites</option>
                  </select>
                </div>

                <div className="filter-field">
                  <div className="filter-field__label-row">
                    <label htmlFor="filter-category">Category</label>
                    {draft.categoryId && (
                      <button
                        type="button"
                        className="filter-field__clear"
                        onClick={() => setDraft((current) => ({ ...current, categoryId: '' }))}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <select
                    id="filter-category"
                    value={draft.categoryId}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, categoryId: event.target.value }))
                    }
                  >
                    <option value="">All categories</option>
                    {categoryOptions.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="filter-field">
                  <div className="filter-field__label-row">
                    <label htmlFor="filter-tag">Tag</label>
                    {draft.tagId && (
                      <button
                        type="button"
                        className="filter-field__clear"
                        onClick={() => setDraft((current) => ({ ...current, tagId: '' }))}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <select
                    id="filter-tag"
                    value={draft.tagId}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, tagId: event.target.value }))
                    }
                  >
                    <option value="">All tags</option>
                    {tags.map((tag) => (
                      <option key={tag.id} value={tag.id}>
                        {tag.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="filter-field-pair">
                  <div className="filter-field">
                    <label htmlFor="notes-from">From</label>
                    <input
                      id="notes-from"
                      type="date"
                      value={draft.from}
                      onChange={(event) =>
                        setDraft((current) => ({ ...current, from: event.target.value }))
                      }
                    />
                  </div>
                  <div className="filter-field">
                    <label htmlFor="notes-to">To</label>
                    <input
                      id="notes-to"
                      type="date"
                      value={draft.to}
                      onChange={(event) =>
                        setDraft((current) => ({ ...current, to: event.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="filter-field__checks">
                  <span>Active filters</span>
                  <div className="filter-field__chips">
                    {draft.status !== 'all' && (
                      <button
                        type="button"
                        className="filter-chip"
                        onClick={() => setDraft((current) => ({ ...current, status: 'all' }))}
                      >
                        {draft.status === 'pinned' ? 'Pinned' : 'Favorites'}
                        <CloseIcon size={13} />
                      </button>
                    )}
                    {draft.categoryId && (
                      <button
                        type="button"
                        className="filter-chip"
                        onClick={() => setDraft((current) => ({ ...current, categoryId: '' }))}
                      >
                        {categories.find((c) => String(c.id) === draft.categoryId)?.name ?? 'Category'}
                        <CloseIcon size={13} />
                      </button>
                    )}
                    {draft.tagId && (
                      <button
                        type="button"
                        className="filter-chip"
                        onClick={() => setDraft((current) => ({ ...current, tagId: '' }))}
                      >
                        {tags.find((tag) => String(tag.id) === draft.tagId)?.name ?? 'Tag'}
                        <CloseIcon size={13} />
                      </button>
                    )}
                    {draft.from && (
                      <button
                        type="button"
                        className="filter-chip"
                        onClick={() => setDraft((current) => ({ ...current, from: '' }))}
                      >
                        From {draft.from}
                        <CloseIcon size={13} />
                      </button>
                    )}
                    {draft.to && (
                      <button
                        type="button"
                        className="filter-chip"
                        onClick={() => setDraft((current) => ({ ...current, to: '' }))}
                      >
                        To {draft.to}
                        <CloseIcon size={13} />
                      </button>
                    )}
                    {!draft.status ||
                    (draft.status === 'all' &&
                      !draft.categoryId &&
                      !draft.tagId &&
                      !draft.from &&
                      !draft.to) ? (
                      <span className="muted filter-field__none">None selected</span>
                    ) : null}
                  </div>
                </div>

                <div className="filter-panel__actions">
                  <button type="button" className="ghost" onClick={clearAll}>
                    Clear All Filters
                  </button>
                  <button type="submit">Apply Filters</button>
                </div>
              </form>
            </>
          )}
        </div>

        <div className="view-segmented" role="group" aria-label="Notes layout">
          <button
            type="button"
            className="view-segmented__button"
            aria-label={view === 'grid' ? 'Grid view' : 'Switch to grid view'}
            aria-pressed={view === 'grid'}
            title="Grid view"
            onClick={() => onViewChange('grid')}
          >
            <GridIcon size={18} />
          </button>
          <button
            type="button"
            className="view-segmented__button"
            aria-label={view === 'list' ? 'List view' : 'Switch to list view'}
            aria-pressed={view === 'list'}
            title="List view"
            onClick={() => onViewChange('list')}
          >
            <ListIcon size={18} />
          </button>
        </div>
      </div>
    </section>
  );
}
