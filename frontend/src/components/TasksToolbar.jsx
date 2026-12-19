import { useEffect, useRef, useState } from 'react';

import {
  CheckSquareIcon,
  CloseIcon,
  FilterIcon,
  GridIcon,
  ListIcon,
  SearchIcon,
  SortIcon,
} from './Icons.jsx';
import { PRIORITIES, PRIORITY_LABELS, SORT_OPTIONS, STATUS_LABELS } from '../utils/tasks.js';

function countActiveFilters(filters) {
  return ['status', 'priority', 'due', 'categoryId', 'tagId', 'taskCategoryId', 'taskTagId'].filter(
    (key) => filters[key],
  ).length;
}

export default function TasksToolbar({
  countLabel,
  sectionLabel,
  search,
  onSearchChange,
  filters,
  onApplyFilters,
  onClearFilters,
  sort,
  onSortChange,
  view,
  onViewChange,
  categories = [],
  tags = [],
  taskCategories = [],
  taskTags = [],
  selectMode,
  onToggleSelectMode,
  selectDisabled = false,
}) {
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState(() => ({
    status: filters.status ?? '',
    priority: filters.priority ?? '',
    due: filters.due ?? '',
    categoryId: filters.categoryId ?? '',
    tagId: filters.tagId ?? '',
    taskCategoryId: filters.taskCategoryId ?? '',
    taskTagId: filters.taskTagId ?? '',
  }));
  const popoverRef = useRef(null);
  const triggerRef = useRef(null);
  const searchRef = useRef(null);
  const activeCount = countActiveFilters(filters);

  function draftFromFilters() {
    return {
      status: filters.status ?? '',
      priority: filters.priority ?? '',
      due: filters.due ?? '',
      categoryId: filters.categoryId ?? '',
      tagId: filters.tagId ?? '',
      taskCategoryId: filters.taskCategoryId ?? '',
      taskTagId: filters.taskTagId ?? '',
    };
  }

  useEffect(() => {
    if (!filterOpen) return undefined;

    const onPointerDown = (event) => {
      if (
        !popoverRef.current?.contains(event.target) &&
        !triggerRef.current?.contains(event.target)
      ) {
        setFilterOpen(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setFilterOpen(false);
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
  }, [filterOpen]);

  function applyFilters() {
    onApplyFilters({ ...draft });
    setFilterOpen(false);
  }

  function clearFilters() {
    setDraft({
      status: '',
      priority: '',
      due: '',
      categoryId: '',
      tagId: '',
      taskCategoryId: '',
      taskTagId: '',
    });
    onClearFilters();
    setFilterOpen(false);
  }

  function setDraftField(key, value) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  return (
    <div className="tasks-toolbar-wrap">
      <div className="tasks-toolbar__meta">
        <span className="tasks-toolbar__section">{sectionLabel}</span>
        <span className="muted tasks-toolbar__count">{countLabel}</span>
      </div>

      <div className="tasks-toolbar">
        <div className="tasks-toolbar__search">
          <SearchIcon size={17} />
          <label className="visually-hidden" htmlFor="tasks-search">
            Search tasks
          </label>
          <input
            ref={searchRef}
            id="tasks-search"
            type="search"
            value={search}
            placeholder="Search tasks, notes, checklist…"
            onChange={(event) => onSearchChange(event.target.value)}
          />
          {search && (
            <button
              type="button"
              className="tasks-toolbar__clear"
              aria-label="Clear task search"
              title="Clear search"
              onClick={() => {
                onSearchChange('');
                searchRef.current?.focus();
              }}
            >
              <CloseIcon size={15} />
            </button>
          )}
        </div>

        <div className="tasks-toolbar__controls">
          <div className="tasks-view-toggle" role="group" aria-label="Task view">
            <button
              type="button"
              className={view === 'kanban' ? 'is-active' : ''}
              aria-pressed={view === 'kanban'}
              aria-label="Kanban board view"
              onClick={() => onViewChange('kanban')}
            >
              <GridIcon size={16} />
              <span>Board</span>
            </button>
            <button
              type="button"
              className={view === 'list' ? 'is-active' : ''}
              aria-pressed={view === 'list'}
              aria-label="List view"
              onClick={() => onViewChange('list')}
            >
              <ListIcon size={16} />
              <span>List</span>
            </button>
          </div>

          <div className="tasks-sort">
            <SortIcon size={16} />
            <label className="visually-hidden" htmlFor="tasks-sort">
              Sort tasks
            </label>
            <select
              id="tasks-sort"
              value={sort}
              onChange={(event) => onSortChange(event.target.value)}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="tasks-filter">
            <button
              ref={triggerRef}
              type="button"
              className={`ghost tasks-filter__trigger${activeCount > 0 ? ' has-filters' : ''}`}
              aria-expanded={filterOpen}
              aria-haspopup="dialog"
              onClick={() => {
                if (!filterOpen) setDraft(draftFromFilters());
                setFilterOpen((open) => !open);
              }}
            >
              <FilterIcon size={16} />
              <span>Filters</span>
              {activeCount > 0 && <span className="tasks-filter__badge">{activeCount}</span>}
            </button>
            {filterOpen && (
              <div
                ref={popoverRef}
                className="tasks-filter__popover"
                role="dialog"
                aria-label="Filter tasks"
              >
                <p className="tasks-filter__title">Filter tasks</p>

                <label htmlFor="task-filter-status">Status</label>
                <select
                  id="task-filter-status"
                  value={draft.status}
                  onChange={(event) => setDraftField('status', event.target.value)}
                >
                  <option value="">Any status</option>
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>

                <label htmlFor="task-filter-priority">Priority</label>
                <select
                  id="task-filter-priority"
                  value={draft.priority}
                  onChange={(event) => setDraftField('priority', event.target.value)}
                >
                  <option value="">Any priority</option>
                  {PRIORITIES.map((value) => (
                    <option key={value} value={value}>
                      {PRIORITY_LABELS[value]}
                    </option>
                  ))}
                </select>

                <label htmlFor="task-filter-due">Due date</label>
                <select
                  id="task-filter-due"
                  value={draft.due}
                  onChange={(event) => setDraftField('due', event.target.value)}
                >
                  <option value="">Any due date</option>
                  <option value="overdue">Overdue</option>
                  <option value="today">Due today</option>
                  <option value="upcoming">Next 7 days</option>
                  <option value="none">No due date</option>
                </select>

                <label htmlFor="task-filter-category">Note category</label>
                <select
                  id="task-filter-category"
                  value={draft.categoryId}
                  onChange={(event) => setDraftField('categoryId', event.target.value)}
                >
                  <option value="">Any category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={String(category.id)}>
                      {category.name}
                    </option>
                  ))}
                </select>

                <label htmlFor="task-filter-tag">Note tag</label>
                <select
                  id="task-filter-tag"
                  value={draft.tagId}
                  onChange={(event) => setDraftField('tagId', event.target.value)}
                >
                  <option value="">Any tag</option>
                  {tags.map((tag) => (
                    <option key={tag.id} value={String(tag.id)}>
                      {tag.name}
                    </option>
                  ))}
                </select>

                <label htmlFor="task-filter-task-category">Task category</label>
                <select
                  id="task-filter-task-category"
                  value={draft.taskCategoryId}
                  onChange={(event) => setDraftField('taskCategoryId', event.target.value)}
                >
                  <option value="">Any task category</option>
                  {taskCategories.map((category) => (
                    <option key={category.id} value={String(category.id)}>
                      {category.name}
                    </option>
                  ))}
                </select>

                <label htmlFor="task-filter-task-tag">Task tag</label>
                <select
                  id="task-filter-task-tag"
                  value={draft.taskTagId}
                  onChange={(event) => setDraftField('taskTagId', event.target.value)}
                >
                  <option value="">Any task tag</option>
                  {taskTags.map((tag) => (
                    <option key={tag.id} value={String(tag.id)}>
                      {tag.name}
                    </option>
                  ))}
                </select>

                <div className="tasks-filter__actions">
                  <button type="button" className="ghost" onClick={clearFilters}>
                    Clear
                  </button>
                  <button type="button" onClick={applyFilters}>
                    Apply filters
                  </button>
                </div>
              </div>
            )}
          </div>

          {view === 'list' && (
            <button
              type="button"
              className={`ghost tasks-select-toggle${selectMode ? ' is-active' : ''}`}
              aria-pressed={Boolean(selectMode)}
              disabled={selectDisabled}
              onClick={onToggleSelectMode}
            >
              <CheckSquareIcon size={16} />
              <span>{selectMode ? 'Done selecting' : 'Select'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
