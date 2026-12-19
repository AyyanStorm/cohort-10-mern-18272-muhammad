import { useEffect, useRef, useState } from 'react';

import {
  ArchiveIcon,
  CheckSquareIcon,
  EditIcon,
  FileTextIcon,
  FlagIcon,
  MoreHorizontalIcon,
  RestoreIcon,
  TrashIcon,
} from './Icons.jsx';
import {
  PRIORITY_LABELS,
  STATUS_LABELS,
  completionPercentage,
  describeDueDate,
} from '../utils/tasks.js';

export default function TaskCard({
  task,
  variant = 'kanban',
  busy = false,
  draggable = false,
  onDragStart,
  onDragEnd,
  onOpen,
  onStatusChange,
  onDuplicate,
  onConvertToNote,
  onArchive,
  onUnarchive,
  onDelete,
  onRestore,
  onPermanentDelete,
  onOpenNote,
  selectionMode = false,
  selected = false,
  onToggleSelect,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);

  const title = task.title?.trim() || 'Untitled task';
  const priority = task.priority || 'none';
  const due = describeDueDate(task);
  const tags = Array.isArray(task.tags) ? task.tags : [];
  const taskTags = Array.isArray(task.task_tags) ? task.task_tags : [];
  const taskCategory = task.task_category ?? null;
  const progress = completionPercentage(task);
  const isTrashed = Boolean(task.deleted_at);
  const isArchived = Boolean(task.archived_at);
  const subtaskCount = Number(task.subtask_count ?? task.subtasks?.length ?? 0);
  const completedSubtasks = Number(task.completed_subtask_count ?? 0);
  const description = (task.description || '').trim();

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
    if (onOpen) actions.push({ key: 'open', label: 'Open / Edit', icon: EditIcon, run: onOpen });
    if (onDuplicate) {
      actions.push({ key: 'duplicate', label: 'Duplicate', icon: FileTextIcon, run: onDuplicate });
    }
    if (onConvertToNote) {
      actions.push({
        key: 'convert',
        label: 'Convert to note',
        icon: FileTextIcon,
        run: onConvertToNote,
      });
    }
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
    if (onOpen) actions.push({ key: 'open', label: 'Open / Edit', icon: EditIcon, run: onOpen });
    if (onDuplicate) {
      actions.push({ key: 'duplicate', label: 'Duplicate', icon: FileTextIcon, run: onDuplicate });
    }
    if (onConvertToNote) {
      actions.push({
        key: 'convert',
        label: 'Convert to note',
        icon: FileTextIcon,
        run: onConvertToNote,
      });
    }
    if (onArchive) {
      actions.push({ key: 'archive', label: 'Archive', icon: ArchiveIcon, run: onArchive });
    }
    if (onDelete) {
      actions.push({
        key: 'delete',
        label: 'Move to Trash',
        icon: TrashIcon,
        danger: true,
        run: onDelete,
      });
    }
  }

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
    action.run(task);
  }

  function handleDragStart(event) {
    if (!draggable) return;
    event.dataTransfer.setData('text/plain', String(task.id));
    event.dataTransfer.effectAllowed = 'move';
    onDragStart?.(task);
  }

  return (
    <article
      className={`task-card task-card--${variant}${selected ? ' task-card--selected' : ''}${
        isTrashed ? ' task-card--trashed' : ''
      }${isArchived ? ' task-card--archived' : ''}`}
      draggable={draggable || undefined}
      onDragStart={handleDragStart}
      onDragEnd={onDragEnd}
      data-task-id={task.id}
    >
      {selectionMode && (
        <label className="task-card__select">
          <input
            type="checkbox"
            checked={selected}
            onChange={() => onToggleSelect?.(task.id)}
            aria-label={`Select ${title}`}
          />
        </label>
      )}

      <div className="task-card__main">
        <div className="task-card__top">
          <div className="task-card__badges">
            {priority !== 'none' && (
              <span className={`task-priority task-priority--${priority}`}>
                <FlagIcon size={12} />
                <span>{PRIORITY_LABELS[priority]}</span>
              </span>
            )}
            {taskCategory && (
              <span className="task-chip task-chip--category">{taskCategory.name}</span>
            )}
            {taskTags.slice(0, 3).map((tag) => (
              <span className="task-chip task-chip--tag" key={`task-tag-${tag.id ?? tag.name}`}>
                #{tag.name}
              </span>
            ))}
            {taskTags.length > 3 && (
              <span
                className="task-chip task-chip--more"
                title={taskTags.map((tag) => tag.name).join(', ')}
              >
                +{taskTags.length - 3}
              </span>
            )}
            {isArchived && !isTrashed && <span className="task-chip">Archived</span>}
            {tags.slice(0, 2).map((tag) => (
              <span className="task-chip task-chip--tag" key={tag.id ?? tag.name}>
                #{tag.name}
              </span>
            ))}
            {tags.length > 2 && (
              <span
                className="task-chip task-chip--more"
                title={tags.map((tag) => tag.name).join(', ')}
              >
                +{tags.length - 2}
              </span>
            )}
          </div>

          <div
            className="task-card__menu"
            ref={menuRef}
            onKeyDown={handleMenuKeyDown}
          >
            <button
              ref={triggerRef}
              type="button"
              className="task-card__more"
              aria-label={`Task actions for ${title}`}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              disabled={busy}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <MoreHorizontalIcon size={18} />
            </button>
            {menuOpen && (
              <div
                ref={panelRef}
                className="task-card__menu-panel"
                role="menu"
                aria-label={`Actions for ${title}`}
              >
                {actions.map((action) => {
                  const Icon = action.icon;
                  return (
                    <button
                      key={action.key}
                      type="button"
                      role="menuitem"
                      className={`task-card__menu-item${action.danger ? ' task-card__menu-item--danger' : ''}`}
                      onClick={() => runAction(action)}
                    >
                      <Icon size={16} />
                      <span>{action.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          className="task-card__title"
          onClick={() => onOpen?.(task)}
        >
          {title}
        </button>

        {description && <p className="task-card__description">{description}</p>}

        <div className="task-card__meta">
          {due && (
            <span
              className={`task-due task-due--${due.tone}`}
              title={task.due_date ? `Due ${task.due_date}` : undefined}
            >
              {due.text}
            </span>
          )}
          {subtaskCount > 0 && (
            <span className="task-subtasks">
              <CheckSquareIcon size={14} />
              <span>
                {completedSubtasks}/{subtaskCount}
              </span>
            </span>
          )}
          {(progress > 0 || subtaskCount > 0) && (
            <span
              className="task-progress"
              role="progressbar"
              aria-label={`Completion for ${title}`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              title={`${progress}% complete`}
            >
              <span className="task-progress__bar" aria-hidden="true">
                <span style={{ width: `${progress}%` }} />
              </span>
              <span>{progress}%</span>
            </span>
          )}
          {task.category && <span className="task-chip task-chip--category">{task.category}</span>}
        </div>
      </div>

      <div className="task-card__footer">
        {task.note ? (
          <button
            type="button"
            className="task-note-link"
            onClick={() => onOpenNote?.(task)}
            title={`Open linked note: ${task.note.title}`}
          >
            <FileTextIcon size={14} />
            <span>{task.note.title || 'Untitled note'}</span>
          </button>
        ) : (
          <span className="task-note-link task-note-link--empty">No linked note</span>
        )}

        {isTrashed ? (
          <span className={`task-status-badge task-status-badge--${task.status}`}>
            {STATUS_LABELS[task.status] || task.status}
          </span>
        ) : (
          <label className="task-status-control">
            <span className="visually-hidden">Status for {title}</span>
            <select
              className={`task-status-select task-status-select--${task.status}`}
              value={task.status}
              disabled={busy}
              onChange={(event) => onStatusChange?.(task.id, event.target.value)}
            >
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </article>
  );
}
