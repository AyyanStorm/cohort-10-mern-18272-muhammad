import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import {
  bulkNotes,
  deleteNote,
  getNoteCounts,
  permanentlyDeleteNote,
  reorderNotes,
  restoreNote,
  updateNote,
} from '../api/notes.js';
import { listCategories } from '../api/categories.js';
import {
  clearSearchHistory,
  createSavedSearch,
  deleteSavedSearch,
  listSavedSearches,
  recordSearchHistory,
} from '../api/searches.js';
import { getTaskSummary } from '../api/tasks.js';
import { listTags } from '../api/tags.js';
import { getInboxCounts } from '../api/inbox.js';
import { listQuickLinks } from '../api/quickLinks.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import QuickLinksDialog from '../components/QuickLinksDialog.jsx';
import DailyDashboard from '../components/DailyDashboard.jsx';
import EmptyState from '../components/EmptyState.jsx';
import FolderBreadcrumbs from '../components/FolderBreadcrumbs.jsx';
import { notebookCoverStyle, safeCover } from '../utils/customization.js';
import Logo from '../components/Logo.jsx';
import ManageLibraryDialog from '../components/ManageLibraryDialog.jsx';
import NoteCard from '../components/NoteCard.jsx';
import NotePreview from '../components/NotePreview.jsx';
import NotesBulkBar from '../components/NotesBulkBar.jsx';
import NotificationBell from '../components/NotificationBell.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import NotesToolbar from '../components/NotesToolbar.jsx';
import SearchAssist from '../components/SearchAssist.jsx';
import ShortcutsDialog from '../components/ShortcutsDialog.jsx';
import Sidebar from '../components/Sidebar.jsx';
import {
  ArchiveIcon,
  ClockIcon,
  CloseIcon,
  FileTextIcon,
  FolderIcon,
  KeyboardIcon,
  LogoutIcon,
  MenuIcon,
  PinIcon,
  PlusIcon,
  SearchIcon,
  StarIcon,
  TagIcon,
  TrashIcon,
  UserIcon,
} from '../components/Icons.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useNotifications } from '../context/NotificationContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { useDebounce } from '../hooks/useDebounce.js';
import { useNotes } from '../hooks/useNotes.js';
import { getErrorMessage } from '../utils/errors.js';
import { isTypingTarget } from '../utils/keyboard.js';
import {
  buildFilterSnapshot,
  hasActiveSearch,
  SORT_VALUES,
  stripSearchOperators,
} from '../utils/search.js';

const EMPTY_FILTERS = {
  search: '',
  sort: 'updated',
  categoryId: null,
  tagId: null,
  tagIds: [],
  tagMatch: 'any',
  from: '',
  to: '',
  updatedFrom: '',
  updatedTo: '',
};

const EMPTY_COUNTS = { all: 0, recent: 0, viewed: 0, pinned: 0, favorites: 0, archive: 0, trash: 0 };

const SECTION_LABELS = {
  pinned: 'Pinned',
  favorites: 'Favorites',
  recent: 'Recently updated',
  viewed: 'Recently viewed',
  archive: 'Archive',
  trash: 'Trash',
};

const ACTIVE_VIEWS = new Set(['all', 'recent', 'pinned', 'favorites']);

function bulkSuccessMessage(action, count) {
  const noun = count === 1 ? 'note' : 'notes';
  if (action === 'move') return `Moved ${count} ${noun}`;
  if (action === 'archive') return `Archived ${count} ${noun}`;
  if (action === 'unarchive') return `Restored ${count} ${noun}`;
  if (action === 'trash') return `Moved ${count} ${noun} to Trash`;
  if (action === 'restore') return `Restored ${count} ${noun}`;
  return `Updated ${count} ${noun}`;
}

function noteTime(value) {
  const time = new Date(value ?? 0).getTime();
  return Number.isNaN(time) ? 0 : time;
}

function compareBySort(a, b, sort) {
  if (sort === 'newest') return noteTime(b.created_at) - noteTime(a.created_at);
  if (sort === 'oldest') return noteTime(a.created_at) - noteTime(b.created_at);
  if (sort === 'title') {
    return String(a.title ?? '').localeCompare(String(b.title ?? ''), undefined, {
      sensitivity: 'base',
    });
  }
  if (sort === 'title_desc') {
    return String(b.title ?? '').localeCompare(String(a.title ?? ''), undefined, {
      sensitivity: 'base',
    });
  }
  if (sort === 'size_desc' || sort === 'size_asc') {
    const diff = String(a.content ?? '').length - String(b.content ?? '').length;
    return sort === 'size_asc' ? diff : -diff;
  }
  if (sort === 'custom') {
    return (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.id - b.id;
  }
  return noteTime(b.updated_at) - noteTime(a.updated_at);
}

function orderNotes(notes, sort, pinnedFirst) {
  return [...notes].sort((a, b) => {
    if (sort !== 'custom' && pinnedFirst && Boolean(b.pinned) !== Boolean(a.pinned)) {
      return Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    }
    return compareBySort(a, b, sort) || b.id - a.id;
  });
}

export default function Dashboard() {
  const { user, logout } = useAuth();
  const { socket } = useSocket();
  const { unreadCount } = useNotifications();
  const navigate = useNavigate();

  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const debouncedSearch = useDebounce(filters.search, 350);
  const [section, setSection] = useState('all');
  const [categories, setCategories] = useState([]);
  const [tags, setTags] = useState([]);
  const [counts, setCounts] = useState(EMPTY_COUNTS);
  const [taskSummary, setTaskSummary] = useState(null);
  const [inboxCount, setInboxCount] = useState(0);
  const [pendingPermanent, setPendingPermanent] = useState(null);
  const [deletingPermanent, setDeletingPermanent] = useState(false);
  const [busyNoteIds, setBusyNoteIds] = useState(() => new Set());
  const [previewRequest, setPreviewRequest] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [manageKind, setManageKind] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchAssistOpen, setSearchAssistOpen] = useState(false);
  const [savedSearches, setSavedSearches] = useState([]);
  const [assistVersion, setAssistVersion] = useState(0);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [pendingBulkTrash, setPendingBulkTrash] = useState(false);
  const [dragNoteId, setDragNoteId] = useState(null);
  const [quickLinks, setQuickLinks] = useState([]);
  const [quickLinksOpen, setQuickLinksOpen] = useState(false);
  const [notesView, setNotesView] = useState(() => {
    try {
      return window.localStorage.getItem('notes-view') === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });

  const profileMenuRef = useRef(null);
  const profileButtonRef = useRef(null);
  const searchInputRef = useRef(null);
  const searchTriggerRef = useRef(null);
  const searchBoxRef = useRef(null);
  const lastHistoryKeyRef = useRef('');
  const skipAssistOnFocusRef = useRef(false);

  const query = useMemo(() => {
    const params = { sort: filters.sort };
    if (debouncedSearch) params.search = debouncedSearch;
    if (filters.from) params.from = filters.from;
    if (filters.to) params.to = filters.to;
    if (filters.categoryId) params.category = filters.categoryId;
    if (filters.tagId) params.tag = filters.tagId;
    if (filters.tagIds?.length) {
      params.tagIds = filters.tagIds.join(',');
      if (filters.tagMatch === 'all') params.tagMatch = 'all';
    }
    if (filters.updatedFrom) params.updatedFrom = filters.updatedFrom;
    if (filters.updatedTo) params.updatedTo = filters.updatedTo;
    if (['pinned', 'favorites', 'recent', 'viewed', 'archive', 'trash'].includes(section)) {
      params.view = section;
    }
    return params;
  }, [
    debouncedSearch,
    filters.sort,
    filters.from,
    filters.to,
    filters.categoryId,
    filters.tagId,
    filters.tagIds,
    filters.tagMatch,
    filters.updatedFrom,
    filters.updatedTo,
    section,
  ]);

  const {
    notes,
    hasMore,
    loadingMore,
    loading,
    error,
    fuzzy,
    setNotes,
    loadMore,
    reload,
  } = useNotes(query);

  async function persistCustomOrder(ordered) {
    const normalized = ordered.map((item, index) => ({ ...item, sort_order: index }));
    setNotes(normalized);
    try {
      await reorderNotes(normalized.map((item) => item.id));
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the custom order'));
      reload();
    }
  }

  function handleDropNote(sourceId, targetId) {
    setDragNoteId(null);
    if (!sourceId || sourceId === targetId) return;
    const current = [...notes];
    const from = current.findIndex((item) => item.id === sourceId);
    const to = current.findIndex((item) => item.id === targetId);
    if (from === -1 || to === -1) return;
    const [moved] = current.splice(from, 1);
    current.splice(to, 0, moved);
    persistCustomOrder(current);
  }

  function moveNoteBy(noteId, delta) {
    const current = [...notes];
    const index = current.findIndex((item) => item.id === noteId);
    const target = index + delta;
    if (index === -1 || target < 0 || target >= current.length) return;
    [current[index], current[target]] = [current[target], current[index]];
    persistCustomOrder(current);
  }

  const previewNote = useMemo(
    () => (previewRequest ? notes.find((note) => note.id === previewRequest.id) ?? null : null),
    [notes, previewRequest],
  );

  const activeCategory = useMemo(
    () => categories.find((category) => category.id === filters.categoryId) ?? null,
    [categories, filters.categoryId],
  );
  const activeTag = useMemo(
    () => tags.find((tag) => tag.id === filters.tagId) ?? null,
    [tags, filters.tagId],
  );

  const refreshMeta = useCallback(async () => {
    const [countResult, categoryResult, tagResult, taskResult, inboxResult] =
      await Promise.allSettled([
        Promise.resolve().then(() => getNoteCounts()),
        Promise.resolve().then(() => listCategories()),
        Promise.resolve().then(() => listTags()),
        Promise.resolve().then(() => getTaskSummary()),
        Promise.resolve().then(() => getInboxCounts()),
      ]);

    if (countResult.status === 'fulfilled' && countResult.value) {
      setCounts((current) => ({ ...current, ...countResult.value }));
    }
    if (categoryResult.status === 'fulfilled') {
      const value = categoryResult.value;
      setCategories(Array.isArray(value) ? value : value?.categories ?? []);
    }
    if (tagResult.status === 'fulfilled') {
      setTags(tagResult.value?.tags ?? []);
    }
    if (taskResult.status === 'fulfilled' && taskResult.value) {
      setTaskSummary(taskResult.value);
    }
    if (inboxResult.status === 'fulfilled' && inboxResult.value) {
      setInboxCount(Number(inboxResult.value.pending ?? 0));
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(refreshMeta, 0);
    return () => clearTimeout(timer);
  }, [refreshMeta]);

  useEffect(() => {
    let active = true;
    listQuickLinks()
      .then((links) => {
        if (active) setQuickLinks(links);
      })
      .catch(() => {});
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

  useEffect(() => {
    if (!profileMenuOpen) return undefined;

    const onPointerDown = (event) => {
      if (!profileMenuRef.current?.contains(event.target)) setProfileMenuOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
        profileButtonRef.current?.focus();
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
  }, [profileMenuOpen]);

  function changeNotesView(nextView) {
    setNotesView(nextView);
    try {
      window.localStorage.setItem('notes-view', nextView);
    } catch {
      // The layout still works for this session if storage is unavailable.
    }
  }

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    let active = true;
    listSavedSearches()
      .then((items) => {
        if (active) setSavedSearches(items);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!searchAssistOpen) return undefined;
    const onPointerDown = (event) => {
      if (!searchBoxRef.current?.contains(event.target)) setSearchAssistOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
    };
  }, [searchAssistOpen]);

  useEffect(() => {
    const term = debouncedSearch.trim();
    if (!searchOpen || !term) {
      lastHistoryKeyRef.current = '';
      return;
    }
    const snapshot = buildFilterSnapshot(filters, section);
    const key = `${term.toLowerCase()}|${JSON.stringify(snapshot)}`;
    if (lastHistoryKeyRef.current === key) return;
    lastHistoryKeyRef.current = key;
    recordSearchHistory({ query: term, filters: snapshot })
      .then(() => setAssistVersion((version) => version + 1))
      .catch(() => {});
  }, [debouncedSearch, searchOpen, filters, section]);

  const resetSelection = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  const updateFilter = useCallback(
    (key, value) => {
      setFilters((current) => ({ ...current, [key]: value }));
      resetSelection();
    },
    [resetSelection],
  );

  const closeSearch = useCallback(
    ({ restoreFocus = false } = {}) => {
      setSearchOpen(false);
      setSearchAssistOpen(false);
      // Never leave a hidden search filter running once the field collapses.
      setFilters((current) => ({ ...current, search: '' }));
      resetSelection();
      if (restoreFocus) {
        // Blur a focused field before handing focus back to the trigger, so the
        // next shortcut key doesn't get typed into the collapsed search box.
        searchInputRef.current?.blur();
        searchTriggerRef.current?.focus();
      }
    },
    [resetSelection],
  );

  const openSearch = useCallback(() => {
    setMenuOpen(false);
    setProfileMenuOpen(false);
    if (searchOpen) {
      searchInputRef.current?.focus();
    } else {
      setSearchOpen(true);
    }
  }, [searchOpen]);

  const handleToolbarOpenChange = useCallback((open) => {
    if (open) {
      setMenuOpen(false);
      setProfileMenuOpen(false);
      setSearchAssistOpen(false);
    }
  }, []);

  const handleSelectSection = useCallback(
    (next) => {
      setSection(next);
      setFilters((current) => ({
        ...current,
        categoryId: null,
        tagId: null,
        tagIds: [],
        tagMatch: 'any',
        from: '',
        to: '',
        updatedFrom: '',
        updatedTo: '',
      }));
      setPreviewRequest(null);
      resetSelection();
    },
    [resetSelection],
  );

  const handleSelectCategory = useCallback(
    (categoryId) => {
      setSection('all');
      setFilters((current) => ({
        ...current,
        categoryId: current.categoryId === categoryId ? null : categoryId,
        tagId: null,
        tagIds: [],
        tagMatch: 'any',
        from: '',
        to: '',
        updatedFrom: '',
        updatedTo: '',
      }));
      resetSelection();
    },
    [resetSelection],
  );

  const handleSelectTag = useCallback(
    (tagId) => {
      setSection('all');
      setFilters((current) => ({
        ...current,
        tagId: current.tagId === tagId ? null : tagId,
        tagIds: [],
        tagMatch: 'any',
        categoryId: null,
        from: '',
        to: '',
        updatedFrom: '',
        updatedTo: '',
      }));
      resetSelection();
    },
    [resetSelection],
  );

  function handleApplyFilters(next) {
    if (section !== 'archive' && section !== 'trash') {
      setSection(next.status);
    }
    setFilters((current) => ({
      ...current,
      categoryId: next.categoryId,
      tagId: next.tagId,
      tagIds: next.tagIds ?? [],
      tagMatch: next.tagMatch === 'all' ? 'all' : 'any',
      from: next.from,
      to: next.to,
      updatedFrom: next.updatedFrom ?? '',
      updatedTo: next.updatedTo ?? '',
    }));
    resetSelection();
  }

  function clearAllFilters() {
    if (section !== 'archive' && section !== 'trash') setSection('all');
    setFilters((current) => ({
      ...current,
      categoryId: null,
      tagId: null,
      tagIds: [],
      tagMatch: 'any',
      from: '',
      to: '',
      updatedFrom: '',
      updatedTo: '',
    }));
    resetSelection();
  }

  function applySearchState({ query: nextQuery = '', filters: savedFilters = {} }) {
    const next = savedFilters ?? {};
    const nextSection =
      next.status === 'pinned' || next.status === 'favorites' ? next.status : 'all';
    setSection(nextSection);
    setFilters((current) => ({
      ...current,
      search: nextQuery ?? '',
      sort: SORT_VALUES.includes(next.sort) ? next.sort : current.sort,
      categoryId: next.categoryId ?? null,
      tagId: next.tagId ?? null,
      tagIds: Array.isArray(next.tagIds)
        ? next.tagIds.map(Number).filter((id) => Number.isInteger(id) && id > 0)
        : [],
      tagMatch: next.tagMatch === 'all' ? 'all' : 'any',
      from: next.from ?? '',
      to: next.to ?? '',
      updatedFrom: next.updatedFrom ?? '',
      updatedTo: next.updatedTo ?? '',
    }));
    setSearchAssistOpen(false);
    if (nextQuery) {
      if (!searchOpen) skipAssistOnFocusRef.current = true;
      setSearchOpen(true);
    } else {
      setSearchOpen(false);
    }
    resetSelection();
  }

  function insertSearchText(value) {
    setFilters((current) => {
      const currentSearch = current.search ?? '';
      const spacer = currentSearch && !/\s$/.test(currentSearch) ? ' ' : '';
      return { ...current, search: `${currentSearch}${spacer}${value}` };
    });
    setSearchOpen(true);
    resetSelection();
    window.setTimeout(() => searchInputRef.current?.focus(), 0);
  }

  function handlePickSuggestion(item) {
    if (!item) return;
    if (item.type === 'history' || item.type === 'saved') {
      applySearchState({ query: item.value ?? '', filters: item.filters ?? {} });
      return;
    }
    if (item.type === 'operator') {
      insertSearchText(item.value);
      setSearchAssistOpen(true);
      return;
    }
    if (item.type === 'tag' || item.type === 'folder' || item.type === 'note') {
      insertSearchText(item.value);
      setSearchAssistOpen(false);
    }
  }

  async function handleSaveSearch(name) {
    const query = filters.search.trim();
    const snapshot = buildFilterSnapshot(filters, section);
    if (!hasActiveSearch(snapshot, query)) {
      throw new Error('Apply a search or filter before saving.');
    }
    const created = await createSavedSearch({ name, query, filters: snapshot });
    setSavedSearches((current) =>
      [...current.filter((item) => item.id !== created.id), created].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
      ),
    );
    setAssistVersion((version) => version + 1);
    toast.success('Search saved');
    return created;
  }

  async function handleDeleteSavedSearch(id) {
    await deleteSavedSearch(id);
    setSavedSearches((current) => current.filter((item) => item.id !== id));
    setAssistVersion((version) => version + 1);
    toast.success('Saved search removed');
  }

  async function handleClearHistory() {
    try {
      await clearSearchHistory();
      setAssistVersion((version) => version + 1);
      toast.success('Search history cleared');
    } catch {
      toast.error('Could not clear search history');
    }
  }

  function countLabel() {
    if (loading) return 'Loading…';
    if (notes.length === 0) {
      const narrowed = Boolean(
        debouncedSearch ||
          filters.categoryId ||
          filters.tagId ||
          filters.tagIds?.length ||
          filters.from ||
          filters.to ||
          filters.updatedFrom ||
          filters.updatedTo ||
          section === 'pinned' ||
          section === 'favorites' ||
          section === 'archive' ||
          section === 'trash',
      );
      return narrowed ? '0 notes' : 'No notes yet';
    }
    return notes.length === 1 ? '1 note' : `${notes.length} notes`;
  }

  function sectionLabel() {
    const parts = [];
    if (SECTION_LABELS[section]) parts.push(SECTION_LABELS[section]);
    if (activeCategory) parts.push(activeCategory.name);
    if (activeTag) parts.push(activeTag.name);
    if (filters.tagIds?.length > 1) parts.push(`${filters.tagIds.length} tags`);
    if (filters.updatedFrom || filters.updatedTo) parts.push('Edited date');
    return parts.join(' · ');
  }

  const toolbarFilters = {
    status: section === 'pinned' || section === 'favorites' ? section : 'all',
    categoryId: filters.categoryId,
    tagId: filters.tagId,
    tagIds: filters.tagIds,
    tagMatch: filters.tagMatch,
    from: filters.from,
    to: filters.to,
    updatedFrom: filters.updatedFrom,
    updatedTo: filters.updatedTo,
  };

  const matchesSection = useCallback(
    (note) => {
      if (note.deleted_at) return section === 'trash';
      if (section === 'trash') return false;
      if (note.archived_at) return section === 'archive';
      if (section === 'archive') return false;
      if (section === 'pinned') return Boolean(note.pinned);
      if (section === 'favorites') return Boolean(note.favorite);
      return true;
    },
    [section],
  );

  useEffect(() => {
    if (!socket) return undefined;

    const pinnedFirst = ACTIVE_VIEWS.has(section) && filters.sort !== 'custom';

    const onCreated = ({ note }) => {
      if (!note || section === 'viewed' || !matchesSection(note)) return;
      setNotes((current) =>
        current.some((item) => item.id === note.id)
          ? current
          : orderNotes([note, ...current], filters.sort, pinnedFirst),
      );
      refreshMeta();
    };
    const onUpdated = ({ note }) => {
      if (!note?.id) return;
      setNotes((current) => {
        const exists = current.some((item) => item.id === note.id);
        if (!matchesSection(note)) {
          return exists ? current.filter((item) => item.id !== note.id) : current;
        }
        if (!exists) return orderNotes([note, ...current], filters.sort, pinnedFirst);
        return orderNotes(
          current.map((item) => (item.id === note.id ? { ...item, ...note } : item)),
          filters.sort,
          pinnedFirst,
        );
      });
      refreshMeta();
    };
    const onDeleted = ({ id }) => {
      setNotes((current) => current.filter((item) => item.id !== id));
      refreshMeta();
    };
    const onBulkUpdated = () => {
      reload();
      refreshMeta();
    };

    socket.on('note:created', onCreated);
    socket.on('note:updated', onUpdated);
    socket.on('note:deleted', onDeleted);
    socket.on('note:bulk_updated', onBulkUpdated);

    return () => {
      socket.off('note:created', onCreated);
      socket.off('note:updated', onUpdated);
      socket.off('note:deleted', onDeleted);
      socket.off('note:bulk_updated', onBulkUpdated);
    };
  }, [socket, setNotes, section, filters.sort, refreshMeta, matchesSection, reload]);

  const dialogOpen =
    shortcutsOpen ||
    Boolean(manageKind) ||
    Boolean(pendingPermanent) ||
    pendingBulkTrash ||
    logoutConfirmOpen;

  useEffect(() => {
    const onKeyDown = (event) => {
      if (dialogOpen) return;

      if (event.key === 'Escape') {
        if (menuOpen) setMenuOpen(false);
        if (profileMenuOpen) {
          setProfileMenuOpen(false);
          profileButtonRef.current?.focus();
        }
        if (searchOpen) {
          event.preventDefault();
          closeSearch({ restoreFocus: true });
        }
        return;
      }

      if (isTypingTarget(event.target)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      if (event.key === '/') {
        event.preventDefault();
        openSearch();
      } else if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        navigate('/notes/new');
      } else if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen(true);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [dialogOpen, menuOpen, profileMenuOpen, searchOpen, closeSearch, openSearch, navigate]);

  async function handleLogout() {
    setLogoutConfirmOpen(false);
    await logout();
    toast.success('Logged out');
    navigate('/login', { replace: true });
  }

  function handleProfileMenuKeyDown(event) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const items = Array.from(profileMenuRef.current?.querySelectorAll('[role="menuitem"]') || []);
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

  function setNoteBusy(id, busy) {
    setBusyNoteIds((current) => {
      const next = new Set(current);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  function applyNoteUpdate(updated, { remove = false } = {}) {
    setNotes((current) => {
      if (remove) return current.filter((note) => note.id !== updated.id);
      if (!current.some((note) => note.id === updated.id)) return current;
      const next = current.map((note) => (note.id === updated.id ? updated : note));
      return orderNotes(next, filters.sort, ACTIVE_VIEWS.has(section) && filters.sort !== 'custom');
    });
  }

  async function handleTogglePin(note) {
    if (busyNoteIds.has(note.id)) return;
    setNoteBusy(note.id, true);
    try {
      const changed = await updateNote(note.id, { pinned: !note.pinned });
      const updated = { ...note, ...changed };
      toast.success(updated.pinned ? 'Note pinned' : 'Note unpinned');
      applyNoteUpdate(updated, { remove: section === 'pinned' && !updated.pinned });
      refreshMeta();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the note'));
    } finally {
      setNoteBusy(note.id, false);
    }
  }

  async function handleNoteColor(note, color) {
    if (busyNoteIds.has(note.id)) return;
    setNoteBusy(note.id, true);
    try {
      const changed = await updateNote(note.id, { color });
      const updated = { ...note, ...changed };
      toast.success(color ? 'Note colour updated' : 'Note colour cleared');
      applyNoteUpdate(updated);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the note colour'));
    } finally {
      setNoteBusy(note.id, false);
    }
  }

  async function handleToggleFavorite(note) {
    if (busyNoteIds.has(note.id)) return;
    setNoteBusy(note.id, true);
    try {
      const changed = await updateNote(note.id, { favorite: !note.favorite });
      const updated = { ...note, ...changed };
      toast.success(
        updated.favorite ? 'Note added to favorites' : 'Note removed from favorites',
      );
      applyNoteUpdate(updated, { remove: section === 'favorites' && !updated.favorite });
      refreshMeta();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the note'));
    } finally {
      setNoteBusy(note.id, false);
    }
  }

  async function handleArchive(note) {
    if (busyNoteIds.has(note.id)) return;
    setNoteBusy(note.id, true);
    try {
      const changed = await updateNote(note.id, { archived: true });
      const updated = { ...note, ...changed };
      applyNoteUpdate(updated, { remove: true });
      toast.success('Note archived');
      refreshMeta();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not archive the note'));
    } finally {
      setNoteBusy(note.id, false);
    }
  }

  async function handleUnarchive(note) {
    if (busyNoteIds.has(note.id)) return;
    setNoteBusy(note.id, true);
    try {
      const changed = await updateNote(note.id, { archived: false });
      const updated = { ...note, ...changed };
      applyNoteUpdate(updated, { remove: true });
      toast.success('Note restored');
      refreshMeta();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not restore the note'));
    } finally {
      setNoteBusy(note.id, false);
    }
  }

  async function handleTrash(note) {
    if (busyNoteIds.has(note.id)) return;
    setNoteBusy(note.id, true);
    try {
      await deleteNote(note.id);
      applyNoteUpdate(note, { remove: true });
      if (previewRequest?.id === note.id) setPreviewRequest(null);
      toast.success('Note moved to Trash');
      refreshMeta();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not move the note to Trash'));
    } finally {
      setNoteBusy(note.id, false);
    }
  }

  async function handleRestoreFromTrash(note) {
    if (busyNoteIds.has(note.id)) return;
    setNoteBusy(note.id, true);
    try {
      const restored = await restoreNote(note.id);
      applyNoteUpdate({ ...note, ...restored, deleted_at: null }, { remove: true });
      toast.success('Note restored');
      refreshMeta();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not restore the note'));
    } finally {
      setNoteBusy(note.id, false);
    }
  }

  function handleRequestPermanentDelete(note) {
    setPendingPermanent(note);
  }

  async function confirmPermanentDelete() {
    if (!pendingPermanent) return;
    setDeletingPermanent(true);
    try {
      await permanentlyDeleteNote(pendingPermanent.id);
      applyNoteUpdate(pendingPermanent, { remove: true });
      if (previewRequest?.id === pendingPermanent.id) setPreviewRequest(null);
      toast.success('Note deleted permanently');
      setPendingPermanent(null);
      refreshMeta();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not permanently delete the note'));
    } finally {
      setDeletingPermanent(false);
    }
  }

  const handleLibraryChanged = useCallback(async () => {
    await refreshMeta();
    reload();
  }, [refreshMeta, reload]);

  function handleLibraryDeleted(id) {
    if (manageKind === 'category' && filters.categoryId === id) {
      setFilters((current) => ({ ...current, categoryId: null }));
    }
    if (manageKind === 'tag' && filters.tagId === id) {
      setFilters((current) => ({ ...current, tagId: null }));
    }
    if (manageKind === 'tag' && filters.tagIds?.includes(id)) {
      setFilters((current) => ({
        ...current,
        tagIds: current.tagIds.filter((tagId) => tagId !== id),
      }));
    }
  }

  function handleToggleSelectionMode() {
    if (selectionMode) {
      setSelectionMode(false);
      setSelectedIds(new Set());
    } else {
      setSelectionMode(true);
    }
  }

  function handleToggleSelect(noteId) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(noteId)) next.delete(noteId);
      else next.add(noteId);
      return next;
    });
  }

  function handleToggleAllLoaded() {
    setSelectedIds((current) => {
      const allLoaded = notes.length > 0 && notes.every((note) => current.has(note.id));
      return allLoaded ? new Set() : new Set(notes.map((note) => note.id));
    });
  }

  async function runBulkAction(action, folderId = null) {
    if (bulkBusy) return;
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const data = await bulkNotes({ ids, action, folderId });
      const count = data?.updated ?? ids.length;
      toast.success(bulkSuccessMessage(action, count));
      setPendingBulkTrash(false);
      setSelectionMode(false);
      setSelectedIds(new Set());
      if (previewRequest && ids.includes(previewRequest.id)) setPreviewRequest(null);
      await Promise.all([Promise.resolve(reload()), refreshMeta()]);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the selected notes'));
    } finally {
      setBulkBusy(false);
    }
  }

  function handleBulkAction(action, folderId) {
    if (bulkBusy || selectedIds.size === 0) return;
    if (action === 'trash') {
      setPendingBulkTrash(true);
      return;
    }
    runBulkAction(action, folderId);
  }

  function handleBreadcrumbSelect(folderId) {
    setSection('all');
    resetSelection();
    setFilters((current) => ({
      ...current,
      categoryId: folderId,
      tagId: null,
      tagIds: [],
      tagMatch: 'any',
      from: '',
      to: '',
      updatedFrom: '',
      updatedTo: '',
    }));
    setPreviewRequest(null);
  }

  function clearSearchFromEmptyState() {
    updateFilter('search', '');
    if (searchOpen) searchInputRef.current?.focus();
  }

  function renderEmptyState() {
    if (debouncedSearch) {
      return (
        <EmptyState
          icon={<SearchIcon size={26} />}
          title={`No notes match "${debouncedSearch}"`}
          description="Try a different keyword, or clear the search to see every note."
        >
          <button type="button" onClick={clearSearchFromEmptyState}>
            Clear search
          </button>
          <button type="button" className="ghost" onClick={() => navigate('/notes/new')}>
            Write a note
          </button>
        </EmptyState>
      );
    }
    if (section === 'pinned') {
      return (
        <EmptyState
          icon={<PinIcon size={26} />}
          title="No pinned notes yet."
          description="Pin important notes from the ··· menu to keep them at the top of your workspace."
        >
          <button type="button" onClick={() => navigate('/notes/new')}>
            Write a note
          </button>
          <button type="button" className="ghost" onClick={() => handleSelectSection('all')}>
            View all notes
          </button>
        </EmptyState>
      );
    }
    if (section === 'favorites') {
      return (
        <EmptyState
          icon={<StarIcon size={26} />}
          title="No favorites yet."
          description="Star notes you want to revisit from the ··· menu on any card."
        >
          <button type="button" onClick={() => navigate('/notes/new')}>
            Write a note
          </button>
          <button type="button" className="ghost" onClick={() => handleSelectSection('all')}>
            View all notes
          </button>
        </EmptyState>
      );
    }
    if (section === 'archive') {
      return (
        <EmptyState
          icon={<ArchiveIcon size={26} />}
          title="Your archive is empty."
          description="Archive notes to tidy your workspace without deleting them."
        >
          <button type="button" className="ghost" onClick={() => handleSelectSection('all')}>
            View all notes
          </button>
        </EmptyState>
      );
    }
    if (section === 'trash') {
      return (
        <EmptyState
          icon={<TrashIcon size={26} />}
          title="Trash is empty."
          description="Deleted notes wait here until you restore or permanently delete them."
        >
          <button type="button" className="ghost" onClick={() => handleSelectSection('all')}>
            View all notes
          </button>
        </EmptyState>
      );
    }
    if (activeCategory) {
      return (
        <EmptyState
          icon={<FolderIcon size={26} />}
          title={`No notes in "${activeCategory.name}" yet.`}
          description="Assign this category from a note's editor to file it here."
        >
          <button type="button" onClick={() => navigate('/notes/new')}>
            Write a note
          </button>
          <button type="button" className="ghost" onClick={() => handleSelectSection('all')}>
            View all notes
          </button>
        </EmptyState>
      );
    }
    if (activeTag) {
      return (
        <EmptyState
          icon={<TagIcon size={26} />}
          title={`No notes tagged "${activeTag.name}".`}
          description="Add this tag to a note from the editor to see it here."
        >
          <button type="button" onClick={() => navigate('/notes/new')}>
            Write a note
          </button>
          <button type="button" className="ghost" onClick={() => handleSelectSection('all')}>
            View all notes
          </button>
        </EmptyState>
      );
    }
    if (
      filters.from ||
      filters.to ||
      filters.updatedFrom ||
      filters.updatedTo ||
      filters.tagIds?.length
    ) {
      return (
        <EmptyState
          icon={<ClockIcon size={26} />}
          title="No notes match these filters."
          description="Try widening the date range or clearing your filters."
        >
          <button type="button" onClick={clearAllFilters}>
            Clear filters
          </button>
          <button type="button" className="ghost" onClick={() => navigate('/notes/new')}>
            Write a note
          </button>
        </EmptyState>
      );
    }
    if (section === 'recent') {
      return (
        <EmptyState
          icon={<ClockIcon size={26} />}
          title="Nothing updated recently."
          description="Write a note and it will appear in your recently updated list."
        >
          <button type="button" onClick={() => navigate('/notes/new')}>
            Write a note
          </button>
          <button type="button" className="ghost" onClick={() => handleSelectSection('all')}>
            View all notes
          </button>
        </EmptyState>
      );
    }
    if (section === 'viewed') {
      return (
        <EmptyState
          icon={<ClockIcon size={26} />}
          title="No recently viewed notes yet."
          description="Open a note and it will appear here so you can get back to it quickly."
        >
          <button type="button" onClick={() => handleSelectSection('all')}>
            View all notes
          </button>
        </EmptyState>
      );
    }
    return (
      <EmptyState
        icon={<FileTextIcon size={26} />}
        title="Your notebook is empty."
        description="Capture your first thought, plan or reminder — it will show up here."
      >
        <button type="button" onClick={() => navigate('/notes/new')}>
          Write a note
        </button>
      </EmptyState>
    );
  }

  return (
    <main id="main-content" className="shell shell--dashboard">
      <header className="app-header">
        <div className="app-header__top">
          <div className="app-header__brand">
            <button
              type="button"
              className="menu-button"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              title={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="notes-navigation"
              onClick={() => {
                setProfileMenuOpen(false);
                if (searchOpen) closeSearch();
                setMenuOpen((open) => !open);
              }}
            >
              <MenuIcon size={22} />
            </button>
            <Logo className="app-header__logo" size={32} />
          </div>
          <div className={`header-actions${searchOpen ? ' header-actions--searching' : ''}`}>
            <WorkspaceSwitcher variant="compact" />
            <button
              type="button"
              className="new-note-button"
              onClick={() => navigate('/notes/new')}
            >
              <PlusIcon size={18} />
              <span>New note</span>
            </button>
            <div
              className={`header-search${searchOpen ? ' header-search--open' : ''}`}
              ref={searchBoxRef}
            >
              <div className="header-search__field">
                <label className="visually-hidden" htmlFor="notes-search">
                  Search notes
                </label>
                <input
                  ref={searchInputRef}
                  id="notes-search"
                  type="search"
                  value={filters.search}
                  placeholder="Search notes, tags, categories…"
                  autoComplete="off"
                  onChange={(event) => updateFilter('search', event.target.value)}
                  onFocus={() => {
                    if (skipAssistOnFocusRef.current) {
                      skipAssistOnFocusRef.current = false;
                      return;
                    }
                    setSearchAssistOpen(true);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      event.preventDefault();
                      event.stopPropagation();
                      closeSearch({ restoreFocus: true });
                    }
                  }}
                  aria-controls={searchOpen ? 'search-assist' : undefined}
                  tabIndex={searchOpen ? 0 : -1}
                  aria-hidden={searchOpen ? undefined : true}
                />
                {filters.search && (
                  <button
                    type="button"
                    className="header-search__clear"
                    aria-label="Clear search"
                    title="Clear search"
                    onClick={() => {
                      updateFilter('search', '');
                      searchInputRef.current?.focus();
                    }}
                  >
                    <CloseIcon size={15} />
                  </button>
                )}
              </div>
              <button
                ref={searchTriggerRef}
                type="button"
                className="header-search__trigger"
                aria-label={searchOpen ? 'Close search' : 'Search notes'}
                title={searchOpen ? 'Close search' : 'Search notes'}
                aria-expanded={searchOpen}
                aria-controls="notes-search"
                onClick={() => {
                  if (searchOpen) {
                    closeSearch();
                  } else {
                    openSearch();
                  }
                }}
              >
                <SearchIcon size={22} />
              </button>
              <SearchAssist
                open={searchOpen && searchAssistOpen}
                query={filters.search}
                reloadKey={assistVersion}
                onPick={handlePickSuggestion}
                onClearHistory={handleClearHistory}
              />
            </div>
            <NotificationBell />
            <div
              className="profile-menu"
              ref={profileMenuRef}
              onKeyDown={handleProfileMenuKeyDown}
            >
              <button
                ref={profileButtonRef}
                type="button"
                className="menu-button profile-menu__trigger"
                aria-label={profileMenuOpen ? 'Close profile menu' : 'Open profile menu'}
                title={profileMenuOpen ? 'Close profile menu' : 'Open profile menu'}
                aria-haspopup="menu"
                aria-expanded={profileMenuOpen}
                aria-controls="profile-menu"
                onClick={() => {
                  setMenuOpen(false);
                  if (searchOpen) closeSearch();
                  setProfileMenuOpen((open) => !open);
                }}
              >
                <UserIcon size={22} />
              </button>
              {profileMenuOpen && (
                <div
                  id="profile-menu"
                  className="profile-menu__panel"
                  role="menu"
                  aria-label="Profile menu"
                >
                  <div className="profile-menu__identity">
                    <span className="profile-menu__name">{user?.name || 'Your account'}</span>
                    {user?.email && <span className="profile-menu__email">{user.email}</span>}
                  </div>
                  <div className="profile-menu__divider" role="presentation" />
                  <button
                    type="button"
                    role="menuitem"
                    className="profile-menu__item"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      navigate('/profile');
                    }}
                  >
                    <UserIcon size={18} />
                    <span>Profile</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="profile-menu__item"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setShortcutsOpen(true);
                    }}
                  >
                    <KeyboardIcon size={18} />
                    <span>Keyboard shortcuts</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className="profile-menu__item profile-menu__item--danger"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setLogoutConfirmOpen(true);
                    }}
                  >
                    <LogoutIcon size={18} />
                    <span>Log out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="page-heading">
        <h1>
          Your <em className="heading-accent">notes</em>
        </h1>
        <p className="muted">Private to {user?.email}</p>
      </div>

      <DailyDashboard />

      {menuOpen && (
        <div
          className="menu-backdrop"
          aria-hidden="true"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <div className="dashboard-layout">
        <Sidebar
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          section={section}
          counts={counts}
          categories={categories}
          tags={tags}
          quickLinks={quickLinks}
          onManageQuickLinks={() => setQuickLinksOpen(true)}
          activeCategoryId={filters.categoryId}
          activeTagId={filters.tagId}
          onSelectSection={handleSelectSection}
          onSelectCategory={handleSelectCategory}
          onSelectTag={handleSelectTag}
          onManageCategories={() => {
            setMenuOpen(false);
            setManageKind('category');
          }}
          onManageTags={() => {
            setMenuOpen(false);
            setManageKind('tag');
          }}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onOpenInbox={() => navigate('/inbox')}
          inboxCount={inboxCount}
          onOpenTasks={() => navigate('/tasks')}
          onOpenProjects={() => navigate('/projects')}
          onOpenProductivity={() => navigate('/productivity')}
          onOpenFiles={() => navigate('/files')}
          onOpenClips={() => navigate('/clips')}
          onOpenKnowledge={() => navigate('/knowledge')}
          onOpenAi={() => navigate('/ai')}
          onOpenCalendar={() => navigate('/calendar')}
          tasksCount={taskSummary?.counts?.active ?? 0}
          onNavigateNotifications={() => navigate('/notifications')}
          unreadCount={unreadCount}
          userRole={user?.role}
          onOpenAdmin={() => navigate('/admin')}
        />

        <section className="list-panel" aria-label="Notes">
          <NotesToolbar
            countLabel={countLabel()}
            sectionLabel={sectionLabel()}
            sort={filters.sort}
            onSortChange={(value) => updateFilter('sort', value)}
            filters={toolbarFilters}
            categories={categories}
            tags={tags}
            statusDisabled={section === 'archive' || section === 'trash'}
            onApplyFilters={handleApplyFilters}
            onClearAll={clearAllFilters}
            view={notesView}
            onViewChange={changeNotesView}
            onOpenChange={handleToolbarOpenChange}
            selectionMode={selectionMode}
            onToggleSelectionMode={handleToggleSelectionMode}
            savedSearches={savedSearches}
            onSaveSearch={handleSaveSearch}
            onApplySavedSearch={(saved) =>
              applySearchState({ query: saved.query ?? '', filters: saved.filters ?? {} })
            }
            onDeleteSavedSearch={handleDeleteSavedSearch}
          />

          <FolderBreadcrumbs
            categories={categories}
            activeId={filters.categoryId}
            onSelect={handleBreadcrumbSelect}
            onAll={() => handleSelectSection('all')}
          />

          {activeCategory && safeCover(activeCategory.cover) && (
            <div
              className="notebook-cover-banner"
              style={notebookCoverStyle(activeCategory.cover)}
              data-testid="notebook-cover-banner"
            >
              <span className="notebook-cover-banner__eyebrow">Notebook cover</span>
              <strong className="notebook-cover-banner__title">{activeCategory.name}</strong>
              <span className="notebook-cover-banner__meta">
                {activeCategory.noteCount ?? 0}{' '}
                {(activeCategory.noteCount ?? 0) === 1 ? 'note' : 'notes'}
              </span>
            </div>
          )}

          {selectionMode && (
            <NotesBulkBar
              selectedCount={selectedIds.size}
              loadedCount={notes.length}
              allSelected={
                notes.length > 0 && notes.every((note) => selectedIds.has(note.id))
              }
              onToggleAll={handleToggleAllLoaded}
              onClear={() => setSelectedIds(new Set())}
              folders={categories}
              section={section}
              busy={bulkBusy}
              onAction={handleBulkAction}
            />
          )}

          {loading && (
            <div
              className="notes-grid notes-grid--skeleton"
              role="status"
              aria-live="polite"
              aria-label="Loading notes"
              data-testid="notes-skeleton"
            >
              <span className="visually-hidden">Loading notes…</span>
              {[0, 1, 2, 3, 4, 5].map((row) => (
                <div className="note-card note-card--skeleton" key={row} aria-hidden="true">
                  <span className="skeleton skeleton--title" />
                  <span className="skeleton skeleton--line" />
                  <span className="skeleton skeleton--line skeleton--short" />
                </div>
              ))}
            </div>
          )}

          {!loading && error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}

          {!loading && !error && fuzzy && debouncedSearch && (
            <p className="search-fuzzy-note" role="status">
              No exact matches — showing close matches for{' '}
              <strong>{stripSearchOperators(debouncedSearch) || debouncedSearch}</strong>.
            </p>
          )}

          {!loading && !error && notes.length === 0 && renderEmptyState()}

          {!loading && !error && notes.length > 0 && (
            <div
              className={`notes-grid ${notesView === 'list' ? 'notes-grid--list' : 'notes-grid--grid'}`}
            >
              {notes.map((note, index) => (
                <NoteCard
                  key={note.id}
                  note={note}
                  draggable={filters.sort === 'custom' && !selectionMode && section !== 'trash'}
                  dragging={dragNoteId === note.id}
                  onDragStart={(id) => setDragNoteId(id)}
                  onDragEnd={() => setDragNoteId(null)}
                  onDropNote={(targetId) => handleDropNote(dragNoteId, targetId)}
                  onMoveUp={
                    filters.sort === 'custom' && index > 0
                      ? () => moveNoteBy(note.id, -1)
                      : undefined
                  }
                  onMoveDown={
                    filters.sort === 'custom' && index < notes.length - 1
                      ? () => moveNoteBy(note.id, 1)
                      : undefined
                  }
                  onOpen={section === 'trash' ? undefined : (id) => navigate(`/notes/${id}`)}
                  onPreview={(selected, meta) =>
                    setPreviewRequest({ id: selected.id, pointerId: meta?.pointerId ?? null })
                  }
                  onTogglePin={handleTogglePin}
                  onColorChange={section === 'trash' || section === 'archive' ? undefined : handleNoteColor}
                  onToggleFavorite={handleToggleFavorite}
                  onArchive={handleArchive}
                  onUnarchive={handleUnarchive}
                  onDelete={handleTrash}
                  onRestore={handleRestoreFromTrash}
                  onPermanentDelete={handleRequestPermanentDelete}
                  onCreateTask={(selected) => navigate(`/tasks?new=1&noteId=${selected.id}`)}
                  searchTerm={stripSearchOperators(debouncedSearch)}
                  busy={busyNoteIds.has(note.id)}
                  selectable={selectionMode}
                  selected={selectedIds.has(note.id)}
                  onSelect={handleToggleSelect}
                />
              ))}
            </div>
          )}

          {!loading && hasMore && (
            <div className="load-more">
              <button
                type="button"
                className="ghost"
                onClick={loadMore}
                disabled={loading || loadingMore}
              >
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            </div>
          )}
        </section>
      </div>

      <NotePreview
        note={previewNote}
        open={Boolean(previewNote)}
        openingPointerId={previewRequest?.pointerId ?? null}
        canOpen={!previewNote?.deleted_at}
        onClose={() => setPreviewRequest(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingPermanent)}
        title="Delete this note permanently?"
        message={
          pendingPermanent
            ? `“${pendingPermanent.title || 'Untitled note'}” will be permanently deleted. This can't be undone.`
            : ''
        }
        confirmLabel={deletingPermanent ? 'Deleting…' : 'Delete permanently'}
        onConfirm={confirmPermanentDelete}
        onCancel={() => {
          if (!deletingPermanent) setPendingPermanent(null);
        }}
      />

      <ConfirmDialog
        open={pendingBulkTrash}
        title="Move selected notes to Trash?"
        message={`${selectedIds.size} selected ${
          selectedIds.size === 1 ? 'note' : 'notes'
        } will be moved to Trash. You can restore them later.`}
        confirmLabel={bulkBusy ? 'Moving…' : 'Move to Trash'}
        onConfirm={() => runBulkAction('trash')}
        onCancel={() => {
          if (!bulkBusy) setPendingBulkTrash(false);
        }}
      />

      <ConfirmDialog
        open={logoutConfirmOpen}
        title="Log out of MemoSpace?"
        message="You'll need to sign in again to get back to your notes."
        confirmLabel="Log out"
        cancelLabel="Stay signed in"
        onConfirm={handleLogout}
        onCancel={() => setLogoutConfirmOpen(false)}
        returnFocusRef={profileButtonRef}
      />

      <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <QuickLinksDialog
        open={quickLinksOpen}
        links={quickLinks}
        onClose={() => setQuickLinksOpen(false)}
        onChanged={setQuickLinks}
      />

      {manageKind && (
        <ManageLibraryDialog
          key={manageKind}
          open
          kind={manageKind}
          items={manageKind === 'tag' ? tags : categories}
          onClose={() => setManageKind(null)}
          onChanged={handleLibraryChanged}
          onDeleted={handleLibraryDeleted}
        />
      )}
    </main>
  );
}
