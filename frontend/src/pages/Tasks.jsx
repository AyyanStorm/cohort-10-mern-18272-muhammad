import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useLocation, useNavigate } from 'react-router-dom';

import {
  archiveTask,
  bulkTasks,
  convertTaskToNote,
  createTask,
  deleteTask,
  duplicateTask,
  getTaskMeta,
  getTaskSummary,
  listTasks,
  permanentlyDeleteTask,
  restoreTask,
  unarchiveTask,
  updateTask,
} from '../api/tasks.js';
import { getNote } from '../api/notes.js';
import { listCategories } from '../api/categories.js';
import { listTags } from '../api/tags.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Logo from '../components/Logo.jsx';
import NotificationBell from '../components/NotificationBell.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import TaskCard from '../components/TaskCard.jsx';
import TaskDialog from '../components/TaskDialog.jsx';
import TaskSidebar from '../components/TaskSidebar.jsx';
import TasksShortcutsDialog from '../components/TasksShortcutsDialog.jsx';
import TasksToolbar from '../components/TasksToolbar.jsx';
import {
  ArchiveIcon,
  CheckCircleIcon,
  CheckSquareIcon,
  ClockIcon,
  MenuIcon,
  PlusIcon,
  SearchIcon,
  TrashIcon,
  UserIcon,
} from '../components/Icons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';
import { useDebounce } from '../hooks/useDebounce.js';
import { getErrorMessage } from '../utils/errors.js';
import { isTypingTarget } from '../utils/keyboard.js';
import {
  EMPTY_TASK_FILTERS,
  STATUS_LABELS,
  TASK_STATUSES,
  todayDateString,
} from '../utils/tasks.js';

const TASK_VIEW_STORAGE_KEY = 'memospace-tasks-view';

const SECTION_LABELS = {
  active: 'All Tasks',
  today: 'Today',
  week: 'This week',
  archive: 'Archive',
  trash: 'Trash',
};

function readInitialView() {
  try {
    const saved = window.localStorage.getItem(TASK_VIEW_STORAGE_KEY);
    if (saved === 'list' || saved === 'kanban') return saved;
  } catch {
    // Fall through to the responsive default.
  }
  return typeof window !== 'undefined' && window.innerWidth < 768 ? 'list' : 'kanban';
}

function hasActiveFilters(filters) {
  return Boolean(
    filters.search ||
      filters.status ||
      filters.priority ||
      filters.due ||
      filters.categoryId ||
      filters.tagId ||
      filters.taskCategoryId ||
      filters.taskTagId,
  );
}

export default function Tasks() {
  const { user } = useAuth();
  const { unreadCount } = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();

  const initialParams = useMemo(() => new URLSearchParams(location.search), [location.search]);
  const initialSectionParam = initialParams.get('view');
  const initialStatusParam = initialParams.get('status');
  const initialOpenNew = initialParams.get('new') === '1';
  const initialNoteId = Number(initialParams.get('noteId'));
  const initialHasNoteId = Number.isInteger(initialNoteId) && initialNoteId > 0;
  const initialTitleParam = initialParams.get('title') ?? '';
  const initialDescriptionParam = initialParams.get('description') ?? '';

  const [menuOpen, setMenuOpen] = useState(false);
  const [section, setSection] = useState(() => {
    if (['today', 'week', 'archive', 'trash'].includes(initialSectionParam)) return initialSectionParam;
    return 'active';
  });
  const [filters, setFilters] = useState(() => ({
    ...EMPTY_TASK_FILTERS,
    status: ['pending', 'in_progress', 'completed'].includes(initialStatusParam)
      ? initialStatusParam
      : '',
  }));
  const [sort, setSort] = useState('due_asc');
  const [view, setView] = useState(readInitialView);
  const [tasks, setTasks] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadToken, setReloadToken] = useState(0);
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState('');
  const [categories, setCategories] = useState([]);
  const [tags, setTags] = useState([]);
  const [taskMeta, setTaskMeta] = useState({ categories: [], tags: [] });
  const [quickTitle, setQuickTitle] = useState('');
  const [quickBusy, setQuickBusy] = useState(false);
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [dialogState, setDialogState] = useState(() =>
    initialOpenNew && !initialHasNoteId
      ? {
          key: 'new-task',
          task: null,
          initialNote: null,
          initialTitle: initialTitleParam,
          initialDescription: initialDescriptionParam,
        }
      : null,
  );
  const [pendingPermanent, setPendingPermanent] = useState(null);
  const [deletingPermanent, setDeletingPermanent] = useState(false);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkTrashOpen, setBulkTrashOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [dragOverStatus, setDragOverStatus] = useState(null);
  const [draggingId, setDraggingId] = useState(null);

  const debouncedSearch = useDebounce(filters.search, 300);
  const draggedIdRef = useRef(null);
  const handledParamsRef = useRef(false);

  const query = useMemo(() => {
    const params = {
      sort,
      view: section === 'today' ? 'today' : section === 'week' ? 'week' : section === 'archive' ? 'archive' : section === 'trash' ? 'trash' : 'active',
      limit: 500,
    };
    if (debouncedSearch) params.search = debouncedSearch;
    if (filters.status) params.status = filters.status;
    if (filters.priority) params.priority = filters.priority;
    if (filters.due) params.due = filters.due;
    if (filters.categoryId) params.category = filters.categoryId;
    if (filters.tagId) params.tag = filters.tagId;
    if (filters.taskCategoryId) params.task_category = filters.taskCategoryId;
    if (filters.taskTagId) params.task_tag = filters.taskTagId;
    return params;
  }, [
    sort,
    section,
    debouncedSearch,
    filters.status,
    filters.priority,
    filters.due,
    filters.categoryId,
    filters.tagId,
    filters.taskCategoryId,
    filters.taskTagId,
  ]);

  const reload = useCallback(() => {
    setReloadToken((token) => token + 1);
  }, []);

  // Parse one-off entry parameters (?new=1&noteId=…, ?status=…, ?view=…).
  // Section and status are seeded in the state initialisers above; this effect
  // only resolves a linked note when opening the create dialog.
  useEffect(() => {
    if (handledParamsRef.current) return;
    handledParamsRef.current = true;
    const params = new URLSearchParams(location.search);
    const openNew = params.get('new') === '1';
    const noteId = Number(params.get('noteId'));
    const titleParam = params.get('title') || '';
    const descriptionParam = params.get('description') || '';

    if (openNew && Number.isInteger(noteId) && noteId > 0) {
      getNote(noteId)
        .then((note) => {
          setDialogState({
            key: `new-note-${note.id}`,
            task: null,
            initialNote: note,
            initialTitle: titleParam || note.title || '',
            initialDescription: descriptionParam,
          });
        })
        .catch(() => {
          setDialogState({
            key: 'new-task',
            task: null,
            initialNote: null,
            initialTitle: titleParam,
            initialDescription: descriptionParam,
          });
        });
    }

    if (openNew || params.get('status') || params.get('view')) {
      navigate('/tasks', { replace: true });
    }
  }, [location.search, navigate]);

  const requestIdRef = useRef(0);

  const loadTasks = useCallback(async () => {
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setLoading(true);
    setError('');
    try {
      const data = await listTasks(query);
      if (requestIdRef.current !== requestId) return;
      const rows = data?.tasks ?? [];
      setTasks(rows);
      setTotal(Number(data?.total ?? rows.length));
      setSelectedIds((current) => {
        if (current.size === 0) return current;
        const visible = new Set(rows.map((task) => task.id));
        const next = new Set([...current].filter((id) => visible.has(id)));
        return next.size === current.size ? current : next;
      });
    } catch (err) {
      if (requestIdRef.current !== requestId) return;
      setError(getErrorMessage(err, 'Could not load your tasks'));
      setTasks([]);
    } finally {
      if (requestIdRef.current === requestId) setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadTasks();
  }, [loadTasks, reloadToken]);

  const loadSummary = useCallback(async () => {
    setSummaryError('');
    try {
      const data = await getTaskSummary();
      setSummary(data);
    } catch (err) {
      setSummaryError(getErrorMessage(err, 'Could not load your task summary'));
    } finally {
      setSummaryLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    loadSummary();
  }, [loadSummary, reloadToken]);

  useEffect(() => {
    const onQuickAddCreated = (event) => {
      if (event.detail?.type && event.detail.type !== 'task') return;
      setReloadToken((token) => token + 1);
    };
    window.addEventListener('memospace:quick-add-created', onQuickAddCreated);
    return () => window.removeEventListener('memospace:quick-add-created', onQuickAddCreated);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      Promise.resolve().then(() => listCategories()),
      Promise.resolve().then(() => listTags()),
      Promise.resolve().then(() => getTaskMeta()),
    ]).then(([categoryResult, tagResult, metaResult]) => {
      if (!active) return;
      if (categoryResult.status === 'fulfilled') {
        const value = categoryResult.value;
        setCategories(Array.isArray(value) ? value : value?.categories ?? []);
      }
      if (tagResult.status === 'fulfilled') {
        setTags(tagResult.value?.tags ?? []);
      }
      if (metaResult.status === 'fulfilled') {
        const value = metaResult.value ?? {};
        setTaskMeta({
          categories: Array.isArray(value.categories) ? value.categories : [],
          tags: Array.isArray(value.tags) ? value.tags : [],
        });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const previousOverflow = document.body.style.overflow;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const openCreateDialog = useCallback(
    (initialStatus = 'pending') => {
      setDialogState({
        key: `new-${Date.now()}`,
        task: null,
        initialNote: null,
        initialTitle: '',
        initialDescription: '',
        initialStatus,
      });
    },
    [],
  );

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      if (isTypingTarget(event.target)) return;
      if (dialogState || shortcutsOpen || pendingPermanent || bulkTrashOpen) return;
      if (event.key === 'n' || event.key === 'N') {
        if (event.shiftKey) return;
        event.preventDefault();
        openCreateDialog();
      } else if (event.key === '/') {
        event.preventDefault();
        document.getElementById('tasks-search')?.focus();
      } else if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen(true);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dialogState, shortcutsOpen, pendingPermanent, bulkTrashOpen, openCreateDialog]);

  function changeView(nextView) {
    setView(nextView);
    setDragOverStatus(null);
    try {
      window.localStorage.setItem(TASK_VIEW_STORAGE_KEY, nextView);
    } catch {
      // The preference is a nicety; the page still works without storage.
    }
  }

  function selectSection(nextSection) {
    setSection(nextSection);
    setFilters((current) => ({ ...current, status: '' }));
    setSelectMode(false);
    setSelectedIds(new Set());
    setMenuOpen(false);
  }

  function selectStatus(nextStatus) {
    setSection('active');
    setFilters((current) => ({ ...current, status: nextStatus }));
    setSelectMode(false);
    setSelectedIds(new Set());
    setMenuOpen(false);
  }

  function applyFilters(next) {
    setFilters((current) => ({
      ...current,
      status: next.status ?? '',
      priority: next.priority ?? '',
      due: next.due ?? '',
      categoryId: next.categoryId ?? '',
      tagId: next.tagId ?? '',
      taskCategoryId: next.taskCategoryId ?? '',
      taskTagId: next.taskTagId ?? '',
    }));
    setSelectedIds(new Set());
  }

  function clearFilters() {
    setFilters({ ...EMPTY_TASK_FILTERS });
    setSelectedIds(new Set());
  }

  function setBusy(id, busy) {
    setBusyIds((current) => {
      const next = new Set(current);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function handleQuickAdd(event) {
    event.preventDefault();
    const title = quickTitle.trim();
    if (!title || quickBusy) {
      return;
    }
    setQuickBusy(true);
    try {
      await createTask({ title, status: 'pending' });
      setQuickTitle('');
      toast.success('Task added');
      reload();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create the task'));
    } finally {
      setQuickBusy(false);
    }
  }

  async function handleStatusChange(id, status) {
    if (busyIds.has(id)) return;
    const current = tasks.find((task) => task.id === id);
    if (!current || current.status === status) return;
    setBusy(id, true);
    try {
      await updateTask(id, { status });
      toast.success(`Moved to ${STATUS_LABELS[status] || status}`);
      reload();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the task status'));
    } finally {
      setBusy(id, false);
    }
  }

  async function handleConvertToNote(task) {
    if (!task || busyIds.has(task.id)) return;
    setBusy(task.id, true);
    try {
      const data = await convertTaskToNote(task.id);
      toast.success(data.linked ? 'Task converted into a linked note' : 'New note created from task');
      setReloadToken((token) => token + 1);
      navigate(`/notes/${data.note.id}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not convert the task to a note'));
    } finally {
      setBusy(task.id, false);
    }
  }

  async function runCardAction(task, action, successMessage, failureMessage) {
    if (busyIds.has(task.id)) return;
    setBusy(task.id, true);
    try {
      await action(task.id);
      toast.success(successMessage);
      if (dialogState?.task?.id === task.id) setDialogState(null);
      reload();
    } catch (err) {
      toast.error(getErrorMessage(err, failureMessage));
    } finally {
      setBusy(task.id, false);
    }
  }

  async function confirmPermanentDelete() {
    if (!pendingPermanent || deletingPermanent) return;
    const target = pendingPermanent;
    setDeletingPermanent(true);
    try {
      await permanentlyDeleteTask(target.id);
      toast.success('Task deleted permanently');
      setPendingPermanent(null);
      if (dialogState?.task?.id === target.id) setDialogState(null);
      reload();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not permanently delete the task'));
    } finally {
      setDeletingPermanent(false);
    }
  }

  async function runBulk(action, value) {
    if (bulkBusy) return;
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const result = await bulkTasks({ ids, action, value });
      const count = result?.updated ?? ids.length;
      const messages = {
        status: `Updated status for ${count} ${count === 1 ? 'task' : 'tasks'}`,
        priority: `Updated priority for ${count} ${count === 1 ? 'task' : 'tasks'}`,
        archive: `Archived ${count} ${count === 1 ? 'task' : 'tasks'}`,
        trash: `Moved ${count} ${count === 1 ? 'task' : 'tasks'} to Trash`,
        restore: `Restored ${count} ${count === 1 ? 'task' : 'tasks'}`,
      };
      toast.success(messages[action] || 'Tasks updated');
      setSelectedIds(new Set());
      setBulkTrashOpen(false);
      reload();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the selected tasks'));
    } finally {
      setBulkBusy(false);
    }
  }

  function requestBulkTrash() {
    if (selectedIds.size === 0) return;
    setBulkTrashOpen(true);
  }

  function toggleSelectMode() {
    setSelectMode((current) => {
      if (current) setSelectedIds(new Set());
      return !current;
    });
  }

  function toggleTaskSelected(id) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const allVisibleSelected = tasks.length > 0 && tasks.every((task) => selectedIds.has(task.id));

  function toggleSelectAll() {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(tasks.map((task) => task.id)));
    }
  }

  function handleTaskSaved(savedTask, warning) {
    const wasEditing = Boolean(dialogState?.task);
    setDialogState(null);
    if (warning) toast.error(warning);
    else toast.success(wasEditing ? 'Task updated' : 'Task created');
    if (savedTask) reload();
  }

  function handleDragStart(task) {
    draggedIdRef.current = task.id;
    setDraggingId(task.id);
  }

  function handleDragEnd() {
    draggedIdRef.current = null;
    setDraggingId(null);
    setDragOverStatus(null);
  }

  function handleColumnDragOver(event, status) {
    if (section === 'trash') return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dragOverStatus !== status) setDragOverStatus(status);
  }

  function handleColumnDrop(event, status) {
    if (section === 'trash') return;
    event.preventDefault();
    const droppedId = Number(event.dataTransfer.getData('text/plain')) || draggedIdRef.current;
    draggedIdRef.current = null;
    setDraggingId(null);
    setDragOverStatus(null);
    if (!droppedId) return;
    const task = tasks.find((item) => item.id === droppedId);
    if (task && task.status !== status) handleStatusChange(task.id, status);
  }

  const counts = summary?.counts ?? {
    active: 0,
    pending: 0,
    in_progress: 0,
    completed: 0,
    overdue: 0,
    due_today: 0,
    upcoming: 0,
    today: 0,
    archive: 0,
    trash: 0,
  };
  const completionRate = summary?.completionRate ?? 0;
  const filtersActive = hasActiveFilters(filters);
  const sectionReadOnly = section === 'archive' || section === 'trash';

  const sectionLabel = useMemo(() => {
    if (section === 'active' && filters.status) {
      return STATUS_LABELS[filters.status] || 'All Tasks';
    }
    return SECTION_LABELS[section] || 'All Tasks';
  }, [section, filters.status]);

  const countLabel = `${total} ${total === 1 ? 'task' : 'tasks'}`;
  const todayLabel = todayDateString();

  function renderEmptyState() {
    const showFilterClear = filtersActive;
    if (section === 'archive') {
      return (
        <EmptyState
          icon={<ArchiveIcon size={26} />}
          title="Archive is empty"
          description="Archived tasks will wait here until you restore or delete them."
        />
      );
    }
    if (section === 'trash') {
      return (
        <EmptyState
          icon={<TrashIcon size={26} />}
          title="Trash is empty"
          description="Tasks you move to Trash stay here until you restore or permanently delete them."
        />
      );
    }
    if (section === 'today') {
      return (
        <EmptyState
          icon={<ClockIcon size={26} />}
          title="Nothing on today’s plate"
          description={`No overdue tasks, tasks due today (${todayLabel}) or in-progress work right now.`}
        >
          <button type="button" onClick={() => openCreateDialog()}>
            <PlusIcon size={17} />
            <span>New task</span>
          </button>
        </EmptyState>
      );
    }
    if (showFilterClear) {
      return (
        <EmptyState
          icon={<SearchIcon size={26} />}
          title="No tasks match this view"
          description="Try a different keyword, or clear the filters to see every task again."
        >
          <button type="button" onClick={clearFilters}>
            Clear filters
          </button>
          <button type="button" className="ghost" onClick={() => openCreateDialog()}>
            New task
          </button>
        </EmptyState>
      );
    }
    return (
      <EmptyState
        icon={<CheckSquareIcon size={26} />}
        title="No tasks yet"
        description="Add a task above, or create one with a due date, priority and checklist so it shows up here."
      >
        <button type="button" onClick={() => openCreateDialog()}>
          <PlusIcon size={17} />
          <span>New task</span>
        </button>
      </EmptyState>
    );
  }

  function renderTaskCard(task, variant) {
    const isTrashed = Boolean(task.deleted_at);
    return (
      <TaskCard
        key={task.id}
        task={task}
        variant={variant}
        busy={busyIds.has(task.id)}
        draggable={variant === 'kanban' && !isTrashed && section !== 'trash'}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onOpen={(selected) => setDialogState({ key: `edit-${selected.id}`, task: selected })}
        onStatusChange={handleStatusChange}
        onDuplicate={(selected) =>
          runCardAction(
            selected,
            duplicateTask,
            'Task duplicated',
            'Could not duplicate the task',
          )
        }
        onConvertToNote={(selected) => handleConvertToNote(selected)}
        onArchive={(selected) =>
          runCardAction(selected, archiveTask, 'Task archived', 'Could not archive the task')
        }
        onUnarchive={(selected) =>
          runCardAction(selected, unarchiveTask, 'Task restored', 'Could not restore the task')
        }
        onDelete={(selected) =>
          runCardAction(
            selected,
            deleteTask,
            'Task moved to Trash',
            'Could not move the task to Trash',
          )
        }
        onRestore={(selected) =>
          runCardAction(selected, restoreTask, 'Task restored', 'Could not restore the task')
        }
        onPermanentDelete={(selected) => setPendingPermanent(selected)}
        onOpenNote={(selected) => navigate(`/notes/${selected.note_id ?? selected.note?.id}`)}
        selectionMode={variant === 'list' && selectMode}
        selected={selectedIds.has(task.id)}
        onToggleSelect={toggleTaskSelected}
      />
    );
  }

  const columns = TASK_STATUSES.map((status) => ({
    status,
    label: STATUS_LABELS[status],
    tasks: tasks.filter((task) => task.status === status),
  }));

  return (
    <main id="main-content" className="shell shell--dashboard tasks-shell">
      <header className="app-header tasks-header">
        <div className="app-header__top">
          <div className="app-header__brand">
            <button
              type="button"
              className="menu-button"
              aria-label="Open navigation"
              aria-controls="tasks-navigation"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              <MenuIcon size={22} />
            </button>
            <Logo className="app-header__logo" size={32} />
          </div>
          <div className="header-actions">
            <WorkspaceSwitcher variant="compact" />
            <button
              type="button"
              className="new-note-button"
              onClick={() => openCreateDialog()}
            >
              <PlusIcon size={18} />
              <span>New task</span>
            </button>
            <NotificationBell />
            <button
              type="button"
              className="menu-button profile-menu__trigger"
              aria-label="Open profile and settings"
              title="Profile & settings"
              onClick={() => navigate('/profile')}
            >
              <UserIcon size={22} />
            </button>
          </div>
        </div>
      </header>

      <div className="page-heading tasks-heading">
        <h1>
          Your <em className="heading-accent">tasks</em>
        </h1>
        <p className="muted">Private to {user?.email}</p>
      </div>

      {menuOpen && (
        <div
          className="menu-backdrop"
          aria-hidden="true"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <div className="dashboard-layout tasks-layout">
        <TaskSidebar
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          section={section}
          statusFilter={filters.status}
          counts={counts}
          onSelectSection={selectSection}
          onSelectStatus={selectStatus}
          onNavigateNotes={() => navigate('/')}
          onNavigateProjects={() => navigate('/projects')}
          onNavigateCalendar={() => navigate('/calendar')}
          onNavigateInbox={() => navigate('/inbox')}
          onNavigateNotifications={() => navigate('/notifications')}
          unreadCount={unreadCount}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />

        <section className="list-panel tasks-panel" aria-label="Tasks">
          <section className="tasks-summary" aria-label="Task progress summary">
            {summaryError && !summary ? (
              <p className="tasks-summary__error" role="alert">
                {summaryError}
              </p>
            ) : (
              <>
                <div className="tasks-summary__progress">
                  <div className="tasks-progress__head">
                    <span>
                      <CheckCircleIcon size={16} />
                      Progress summary
                    </span>
                    <strong>{completionRate}%</strong>
                  </div>
                  <div
                    className="tasks-progress__track"
                    role="progressbar"
                    aria-label="Task completion"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={completionRate}
                  >
                    <span style={{ width: `${completionRate}%` }} />
                  </div>
                  <p className="tasks-progress__meta">
                    {counts.completed} of {counts.active} active{' '}
                    {counts.active === 1 ? 'task' : 'tasks'} completed
                  </p>
                </div>
                <dl className="tasks-summary__counts">
                  <div className="tasks-summary__stat tasks-summary__stat--pending">
                    <dt>Pending</dt>
                    <dd>{summaryLoading ? '—' : counts.pending}</dd>
                  </div>
                  <div className="tasks-summary__stat tasks-summary__stat--progress">
                    <dt>In Progress</dt>
                    <dd>{summaryLoading ? '—' : counts.in_progress}</dd>
                  </div>
                  <div className="tasks-summary__stat tasks-summary__stat--completed">
                    <dt>Completed</dt>
                    <dd>{summaryLoading ? '—' : counts.completed}</dd>
                  </div>
                  <div
                    className={`tasks-summary__stat tasks-summary__stat--overdue${counts.overdue > 0 ? ' is-alert' : ''}`}
                  >
                    <dt>Overdue</dt>
                    <dd>{summaryLoading ? '—' : counts.overdue}</dd>
                  </div>
                  <div className="tasks-summary__stat tasks-summary__stat--today">
                    <dt>Due today</dt>
                    <dd>{summaryLoading ? '—' : counts.due_today}</dd>
                  </div>
                </dl>
              </>
            )}
          </section>

          {!sectionReadOnly && (
            <form className="tasks-quick-add" onSubmit={handleQuickAdd}>
              <PlusIcon size={18} aria-hidden="true" />
              <label className="visually-hidden" htmlFor="tasks-quick-add">
                Quick add a task
              </label>
              <input
                id="tasks-quick-add"
                type="text"
                value={quickTitle}
                maxLength={255}
                placeholder="Quick add a task…"
                onChange={(event) => setQuickTitle(event.target.value)}
                disabled={quickBusy}
              />
              <button type="submit" disabled={!quickTitle.trim() || quickBusy}>
                {quickBusy ? 'Adding…' : 'Add task'}
              </button>
            </form>
          )}

          <TasksToolbar
            countLabel={countLabel}
            sectionLabel={sectionLabel}
            search={filters.search}
            onSearchChange={(value) => {
              setFilters((current) => ({ ...current, search: value }));
              setSelectedIds(new Set());
            }}
            filters={filters}
            onApplyFilters={applyFilters}
            onClearFilters={clearFilters}
            sort={sort}
            onSortChange={setSort}
            view={view}
            onViewChange={changeView}
            categories={categories}
            tags={tags}
            taskCategories={taskMeta.categories}
            taskTags={taskMeta.tags}
            selectMode={selectMode}
            onToggleSelectMode={toggleSelectMode}
            selectDisabled={section === 'trash'}
          />

          {view === 'list' && selectMode && (
            <div className="tasks-bulk-bar" role="region" aria-label="Bulk actions">
              <label className="tasks-bulk-bar__all">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={toggleSelectAll}
                  disabled={tasks.length === 0}
                />
                <span>
                  {selectedIds.size > 0
                    ? `${selectedIds.size} selected`
                    : 'Select all visible'}
                </span>
              </label>
              <div className="tasks-bulk-bar__actions">
                <label className="visually-hidden" htmlFor="bulk-status">
                  Bulk change status
                </label>
                <select
                  id="bulk-status"
                  value=""
                  disabled={bulkBusy || selectedIds.size === 0}
                  onChange={(event) => {
                    if (event.target.value) runBulk('status', event.target.value);
                  }}
                >
                  <option value="">Set status…</option>
                  {Object.entries(STATUS_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
                <label className="visually-hidden" htmlFor="bulk-priority">
                  Bulk change priority
                </label>
                <select
                  id="bulk-priority"
                  value=""
                  disabled={bulkBusy || selectedIds.size === 0}
                  onChange={(event) => {
                    if (event.target.value) runBulk('priority', event.target.value);
                  }}
                >
                  <option value="">Set priority…</option>
                  <option value="none">No priority</option>
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                </select>
                {section === 'active' && (
                  <button
                    type="button"
                    className="ghost"
                    disabled={bulkBusy || selectedIds.size === 0}
                    onClick={() => runBulk('archive')}
                  >
                    Archive
                  </button>
                )}
                {section === 'trash' ? (
                  <button
                    type="button"
                    className="ghost"
                    disabled={bulkBusy || selectedIds.size === 0}
                    onClick={() => runBulk('restore')}
                  >
                    Restore
                  </button>
                ) : (
                  <button
                    type="button"
                    className="ghost"
                    disabled={bulkBusy || selectedIds.size === 0}
                    onClick={requestBulkTrash}
                  >
                    Move to Trash
                  </button>
                )}
                <button
                  type="button"
                  className="ghost"
                  disabled={bulkBusy || selectedIds.size === 0}
                  onClick={() => setSelectedIds(new Set())}
                >
                  Clear selection
                </button>
              </div>
            </div>
          )}

          {loading && (
            <div
              className="tasks-skeleton"
              role="status"
              aria-live="polite"
              aria-label="Loading tasks"
              data-testid="tasks-skeleton"
            >
              <span className="visually-hidden">Loading tasks…</span>
              {[0, 1, 2].map((column) => (
                <div className="task-column task-column--skeleton" key={column} aria-hidden="true">
                  <span className="skeleton skeleton--title" />
                  <div className="task-card task-card--skeleton">
                    <span className="skeleton skeleton--line" />
                    <span className="skeleton skeleton--line skeleton--short" />
                  </div>
                  <div className="task-card task-card--skeleton">
                    <span className="skeleton skeleton--line" />
                    <span className="skeleton skeleton--line skeleton--short" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {!loading && error && (
            <div className="tasks-error" role="alert">
              <p>{error}</p>
              <button type="button" className="ghost" onClick={reload}>
                Retry
              </button>
            </div>
          )}

          {!loading && !error && tasks.length === 0 && renderEmptyState()}

          {!loading && !error && tasks.length > 0 && view === 'kanban' && (
            <div className="tasks-board" aria-label="Kanban board">
              {columns.map((column) => (
                <section
                  key={column.status}
                  className={`task-column task-column--${column.status}${
                    dragOverStatus === column.status ? ' task-column--drag-over' : ''
                  }${draggingId ? ' task-column--dragging' : ''}`}
                  aria-label={`${column.label} tasks`}
                  onDragOver={(event) => handleColumnDragOver(event, column.status)}
                  onDragLeave={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget)) {
                      setDragOverStatus((current) =>
                        current === column.status ? null : current,
                      );
                    }
                  }}
                  onDrop={(event) => handleColumnDrop(event, column.status)}
                >
                  <header className="task-column__head">
                    <span className={`task-column__dot task-column__dot--${column.status}`} />
                    <h2>{column.label}</h2>
                    <span className="task-column__count">{column.tasks.length}</span>
                  </header>
                  <div className="task-column__body">
                    {column.tasks.length === 0 ? (
                      <p className="task-column__empty">
                        {section === 'trash'
                          ? 'No trashed tasks here'
                          : section === 'archive'
                            ? 'No archived tasks here'
                            : 'Drop a task here'}
                      </p>
                    ) : (
                      column.tasks.map((task) => renderTaskCard(task, 'kanban'))
                    )}
                  </div>
                </section>
              ))}
            </div>
          )}

          {!loading && !error && tasks.length > 0 && view === 'list' && (
            <div className="tasks-list" aria-label="Task list">
              {tasks.map((task) => renderTaskCard(task, 'list'))}
            </div>
          )}
        </section>
      </div>

      {dialogState && (
        <TaskDialog
          key={dialogState.key}
          open
          task={dialogState.task}
          initialNote={dialogState.initialNote}
          initialTitle={dialogState.initialTitle}
          initialDescription={dialogState.initialDescription}
          initialStatus={dialogState.initialStatus}
          availableTasks={tasks}
          onClose={() => setDialogState(null)}
          onOpenNote={(noteId) => {
            setDialogState(null);
            navigate(`/notes/${noteId}`);
          }}
          onSaved={handleTaskSaved}
        />
      )}

      <ConfirmDialog
        open={Boolean(pendingPermanent)}
        title="Delete this task permanently?"
        message={
          pendingPermanent
            ? `“${pendingPermanent.title || 'Untitled task'}” will be permanently deleted. Its linked note stays in your notes. This can't be undone.`
            : ''
        }
        confirmLabel={deletingPermanent ? 'Deleting…' : 'Delete permanently'}
        onConfirm={confirmPermanentDelete}
        onCancel={() => {
          if (!deletingPermanent) setPendingPermanent(null);
        }}
      />

      <ConfirmDialog
        open={bulkTrashOpen}
        title={`Move ${selectedIds.size} ${selectedIds.size === 1 ? 'task' : 'tasks'} to Trash?`}
        message="You can restore them from Trash later. Linked notes are never deleted with tasks."
        confirmLabel={bulkBusy ? 'Moving…' : 'Move to Trash'}
        cancelLabel="Cancel"
        onConfirm={() => runBulk('trash')}
        onCancel={() => {
          if (!bulkBusy) setBulkTrashOpen(false);
        }}
      />

      <TasksShortcutsDialog
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </main>
  );
}
