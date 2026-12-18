import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { deleteNote } from '../api/notes.js';
import { listTags } from '../api/tags.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import NoteCard from '../components/NoteCard.jsx';
import NotePreview from '../components/NotePreview.jsx';
import Logo from '../components/Logo.jsx';
import FilterMenu from '../components/FilterMenu.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { useDebounce } from '../hooks/useDebounce.js';
import { useNotes } from '../hooks/useNotes.js';
import { getErrorMessage } from '../utils/errors.js';

const EMPTY_FILTERS = { search: '', sort: 'newest', from: '', to: '' };

function MenuIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function FolderIcon() {
  return (
    <svg className="tags-folder__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg className="tags-folder__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function UserIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-3.3 3.6-6 8-6s8 2.7 8 6" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.2-3.2" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function LogoutIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  );
}

function GridViewIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="2.5" y="2.5" width="6" height="6" rx="1.3" />
      <rect x="11.5" y="2.5" width="6" height="6" rx="1.3" />
      <rect x="2.5" y="11.5" width="6" height="6" rx="1.3" />
      <rect x="11.5" y="11.5" width="6" height="6" rx="1.3" />
    </svg>
  );
}

function ListViewIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 4h10M7 10h10M7 16h10" />
      <circle cx="3" cy="4" r="1" fill="currentColor" stroke="none" />
      <circle cx="3" cy="10" r="1" fill="currentColor" stroke="none" />
      <circle cx="3" cy="16" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

export default function Dashboard() {
  const { user, logout } = useAuth();
  const { socket } = useSocket();
  const navigate = useNavigate();
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const debouncedSearch = useDebounce(filters.search, 350);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [previewRequest, setPreviewRequest] = useState(null);
  const [tags, setTags] = useState([]);
  const [activeTagId, setActiveTagId] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tagsFolderOpen, setTagsFolderOpen] = useState(true);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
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

  const query = useMemo(() => {
    const params = { sort: filters.sort };
    if (debouncedSearch) params.search = debouncedSearch;
    if (filters.from) params.from = filters.from;
    if (filters.to) params.to = filters.to;
    if (activeTagId) params.tag = activeTagId;
    return params;
  }, [debouncedSearch, filters.sort, filters.from, filters.to, activeTagId]);

  const { notes, hasMore, loadingMore, loading, error, setNotes, loadMore } = useNotes(query);
  const previewNote = useMemo(
    () => (previewRequest ? (notes.find((note) => note.id === previewRequest.id) ?? null) : null),
    [notes, previewRequest],
  );

  const activeTag = useMemo(
    () => tags.find((tag) => tag.id === activeTagId) ?? null,
    [tags, activeTagId],
  );

  const toggleTag = useCallback((tagId) => {
    setActiveTagId((current) => (current === tagId ? null : tagId));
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

  // Sidebar tag counts follow the list: refreshed on mount and whenever the
  // loaded notes change (create/delete/open-another-page).
  useEffect(() => {
    let active = true;
    listTags()
      .then((data) => {
        if (active) setTags(data.tags ?? []);
      })
      .catch(() => {
        // The sidebar is informational; a failure must not block the notes list.
      });
    return () => {
      active = false;
    };
  }, [notes]);

  const updateFilter = useCallback((key, value) => {
    setFilters((current) => ({ ...current, [key]: value }));
  }, []);

  function closeSearch({ restoreFocus = false } = {}) {
    setSearchOpen(false);
    // Never leave a hidden search filter running once the field collapses.
    updateFilter('search', '');
    if (restoreFocus) searchTriggerRef.current?.focus();
  }

  useEffect(() => {
    if (!socket) return undefined;

    const onCreated = ({ note }) => {
      setNotes((current) => (current.some((item) => item.id === note.id) ? current : [note, ...current]));
    };
    const onUpdated = ({ note }) => {
      setNotes((current) => current.map((item) => (item.id === note.id ? note : item)));
    };
    const onDeleted = ({ id }) => {
      setNotes((current) => current.filter((item) => item.id !== id));
    };

    socket.on('note:created', onCreated);
    socket.on('note:updated', onUpdated);
    socket.on('note:deleted', onDeleted);

    return () => {
      socket.off('note:created', onCreated);
      socket.off('note:updated', onUpdated);
      socket.off('note:deleted', onDeleted);
    };
  }, [socket, setNotes]);

  const countLabel = useMemo(() => {
    if (notes.length === 0) return 'No notes yet';
    return notes.length === 1 ? '1 note' : `${notes.length} notes`;
  }, [notes.length]);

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

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    const snapshot = notes;
    setNotes((current) => current.filter((note) => note.id !== pendingDelete.id));

    try {
      await deleteNote(pendingDelete.id);
      toast.success('Note deleted');
      setPendingDelete(null);
    } catch (err) {
      setNotes(snapshot);
      toast.error(getErrorMessage(err, 'Could not delete the note'));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="shell shell--dashboard">
      <header className="app-header">
        <div className="app-header__top">
          <div className="app-header__brand">
            <button
              type="button"
              className="menu-button"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              title={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="tags-menu"
              onClick={() => {
                setProfileMenuOpen(false);
                if (searchOpen) closeSearch();
                setMenuOpen((open) => !open);
              }}
            >
              <MenuIcon />
            </button>
            <Logo className="app-header__logo" size={32} />
          </div>
          <div className={`header-actions${searchOpen ? ' header-actions--searching' : ''}`}>
            <button
              type="button"
              className="new-note-button"
              onClick={() => navigate('/notes/new')}
            >
              <PlusIcon />
              <span>New note</span>
            </button>
          <div className={`header-search${searchOpen ? ' header-search--open' : ''}`}>
            <div className="header-search__field">
              <label className="visually-hidden" htmlFor="notes-search">
                Search notes
              </label>
              <input
                ref={searchInputRef}
                id="notes-search"
                type="search"
                value={filters.search}
                placeholder="Search Notes"
                onChange={(event) => updateFilter('search', event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    closeSearch({ restoreFocus: true });
                  }
                }}
                tabIndex={searchOpen ? 0 : -1}
                aria-hidden={searchOpen ? undefined : true}
              />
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
                  setMenuOpen(false);
                  setProfileMenuOpen(false);
                  setSearchOpen(true);
                }
              }}
            >
              <SearchIcon />
            </button>
          </div>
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
              <UserIcon />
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
                  className="profile-menu__item profile-menu__item--danger"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setLogoutConfirmOpen(true);
                  }}
                >
                  <LogoutIcon />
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

      {menuOpen && (
        <div
          className="menu-backdrop"
          aria-hidden="true"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <div className="dashboard-layout">
        <aside
          id="tags-menu"
          className={`sidebar${menuOpen ? ' sidebar--open' : ''}`}
          aria-label="Tags"
        >
          <div className="sidebar__head">
            <h2 className="sidebar__heading">Menu</h2>
            <button
              type="button"
              className="sidebar__close"
              aria-label="Close tags menu"
              onClick={() => setMenuOpen(false)}
            >
              <CloseIcon />
            </button>
          </div>

          <div className={`tags-folder${tagsFolderOpen ? ' tags-folder--open' : ''}`}>
            <button
              type="button"
              className="tags-folder__toggle"
              aria-expanded={tagsFolderOpen}
              onClick={() => setTagsFolderOpen((open) => !open)}
            >
              <span className="tags-folder__label">
                <FolderIcon />
                <span>Tags</span>
              </span>
              <ChevronIcon />
            </button>
            <div className="tags-folder__items" hidden={!tagsFolderOpen}>
              {tags.length === 0 ? (
                <p className="muted tags-folder__empty">No tags yet. Add tags from a note.</p>
              ) : (
                <ul className="sidebar-list">
                  {tags.map((tag) => (
                    <li className="sidebar-tag" key={tag.id}>
                      <button
                        type="button"
                        className="sidebar-tag__button"
                        aria-pressed={activeTagId === tag.id}
                        onClick={() => {
                          toggleTag(tag.id);
                          setMenuOpen(false);
                        }}
                      >
                        <span className="sidebar-tag__name">{tag.name}</span>
                        <span className="sidebar-tag__count" aria-label={`${tag.noteCount} notes`}>
                          {tag.noteCount}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </aside>

        <section className="list-panel">
        <div className="list-panel__header">
          <h2 className="badge">{loading ? 'Loading…' : countLabel}</h2>
          <div className="list-panel__header-actions">
            {activeTag && (
              <button
                type="button"
                className="ghost list-panel__tag-clear"
                onClick={() => setActiveTagId(null)}
              >
                Clear tag filter
              </button>
            )}
            <button
              type="button"
              className="menu-button view-toggle"
              aria-label={notesView === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
              title={notesView === 'grid' ? 'Switch to list view' : 'Switch to grid view'}
              onClick={() => changeNotesView(notesView === 'grid' ? 'list' : 'grid')}
            >
              {notesView === 'grid' ? <GridViewIcon /> : <ListViewIcon />}
            </button>
            <FilterMenu
              sort={filters.sort}
              onSortChange={(value) => updateFilter('sort', value)}
              from={filters.from}
              onFromChange={(value) => updateFilter('from', value)}
              to={filters.to}
              onToChange={(value) => updateFilter('to', value)}
              onOpenChange={(open) => {
                if (open) {
                  setMenuOpen(false);
                  setProfileMenuOpen(false);
                  if (searchOpen) closeSearch();
                }
              }}
            />
          </div>
        </div>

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

        {!loading && !error && notes.length === 0 && (
          <div className="empty-state">
            <p>
              {debouncedSearch
                ? `No notes match "${debouncedSearch}"`
                : activeTag
                  ? `No notes tagged "${activeTag.name}".`
                  : filters.from || filters.to
                    ? 'No notes match your filters.'
                    : 'Your notebook is empty.'}
            </p>
            <button type="button" onClick={() => navigate('/notes/new')}>
              Write a note
            </button>
          </div>
        )}

        {!loading && (
          <div className={`notes-grid ${notesView === 'list' ? 'notes-grid--list' : 'notes-grid--grid'}`}>
            {notes.map((note) => (
              <NoteCard
                key={note.id}
                note={note}
                onOpen={(id) => navigate(`/notes/${id}`)}
                onPreview={(selected, meta) =>
                  setPreviewRequest({ id: selected.id, pointerId: meta?.pointerId ?? null })
                }
                onDelete={setPendingDelete}
              />
            ))}
          </div>
        )}

        {!loading && hasMore && (
          <div className="load-more">
            <button type="button" className="ghost" onClick={loadMore} disabled={loading || loadingMore}>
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
        onClose={() => setPreviewRequest(null)}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete this note?"
        message={pendingDelete ? `“${pendingDelete.title}” will be permanently removed.` : ''}
        confirmLabel={deleting ? 'Deleting…' : 'Delete'}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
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
    </main>
  );
}
