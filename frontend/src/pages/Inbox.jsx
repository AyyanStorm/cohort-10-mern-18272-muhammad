import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import {
  deleteInboxItem,
  getInboxCounts,
  listInbox,
  organizeInboxItem,
  updateInboxItem,
} from '../api/inbox.js';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import EmptyState from '../components/EmptyState.jsx';
import InboxComposer from '../components/InboxComposer.jsx';
import InboxItemCard, { INBOX_TYPE_LABELS } from '../components/InboxItemCard.jsx';
import NotificationBell from '../components/NotificationBell.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import { InboxIcon, SearchIcon, CloseIcon } from '../components/Icons.jsx';
import { useDebounce } from '../hooks/useDebounce.js';
import { getErrorMessage } from '../utils/errors.js';

const STATUS_TABS = [
  { id: 'pending', label: 'Pending' },
  { id: 'organized', label: 'Organized' },
  { id: 'all', label: 'All' },
];

const TYPE_OPTIONS = ['note', 'task', 'link', 'idea', 'file'];

export default function Inbox() {
  const navigate = useNavigate();
  const location = useLocation();
  const captureRequested = useMemo(
    () => new URLSearchParams(location.search).get('capture') === '1',
    [location.search],
  );

  const [status, setStatus] = useState('pending');
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ pending: 0, organized: 0, total: 0, byType: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [busyId, setBusyId] = useState(null);
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const params = { status, limit: 50 };
        if (type) params.type = type;
        if (debouncedSearch.trim()) params.search = debouncedSearch.trim();
        const [listResult, countsResult] = await Promise.allSettled([
          listInbox(params),
          getInboxCounts(),
        ]);
        if (!active) return;
        if (listResult.status === 'fulfilled') {
          setItems(listResult.value?.items ?? []);
        } else {
          throw listResult.reason;
        }
        if (countsResult.status === 'fulfilled' && countsResult.value) {
          setCounts({
            pending: countsResult.value.pending ?? 0,
            organized: countsResult.value.organized ?? 0,
            total: countsResult.value.total ?? 0,
            byType: countsResult.value.byType ?? {},
          });
        }
      } catch (loadError) {
        if (!active) return;
        setError(getErrorMessage(loadError, 'Could not load your inbox'));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [status, type, debouncedSearch, reloadTick]);

  function broadcastChange() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('memospace:inbox-updated'));
    }
  }

  function handleCreated(item) {
    const matchesFilters =
      status === 'pending' &&
      (!type || type === item.type) &&
      !debouncedSearch.trim();
    if (matchesFilters) {
      setItems((current) => [item, ...current]);
    } else {
      setReloadTick((tick) => tick + 1);
    }
    setCounts((current) => ({
      pending: (current.pending ?? 0) + 1,
      organized: current.organized ?? 0,
      total: (current.total ?? 0) + 1,
      byType: {
        ...(current.byType ?? {}),
        [item.type]: (current.byType?.[item.type] ?? 0) + 1,
      },
    }));
    broadcastChange();
  }

  async function handleOrganize(item, target) {
    setBusyId(item.id);
    try {
      const data = await organizeInboxItem(item.id, { target });
      const organizedItem = data.item;
      setItems((current) => {
        if (status === 'pending') return current.filter((row) => row.id !== item.id);
        return current.map((row) => (row.id === item.id ? organizedItem : row));
      });
      setCounts((current) => ({
        ...current,
        pending: Math.max(0, (current.pending ?? 0) - 1),
        organized: (current.organized ?? 0) + 1,
      }));
      toast.success(
        data.target?.type === 'note'
          ? `Saved as note: ${data.target.title || 'Untitled'}`
          : 'Moved to tasks',
      );
      broadcastChange();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not organize this item.'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleUpdate(id, payload) {
    setBusyId(id);
    try {
      const updated = await updateInboxItem(id, payload);
      setItems((current) => current.map((row) => (row.id === id ? updated : row)));
      toast.success('Inbox item updated');
      broadcastChange();
      return updated;
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!pendingDelete || deleting) return;
    const item = pendingDelete;
    setDeleting(true);
    setBusyId(item.id);
    try {
      await deleteInboxItem(item.id);
      setItems((current) => current.filter((row) => row.id !== item.id));
      setCounts((current) => ({
        ...current,
        pending: item.status === 'pending' ? Math.max(0, (current.pending ?? 0) - 1) : current.pending,
        organized:
          item.status === 'organized'
            ? Math.max(0, (current.organized ?? 0) - 1)
            : current.organized,
        total: Math.max(0, (current.total ?? 0) - 1),
      }));
      toast.success('Inbox item deleted');
      setPendingDelete(null);
      broadcastChange();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete this item.'));
    } finally {
      setDeleting(false);
      setBusyId(null);
    }
  }

  function handleOpenTarget(item) {
    if (item.organizedTarget === 'task') {
      navigate('/tasks');
    } else if (item.organizedId) {
      navigate(`/notes/${item.organizedId}`);
    }
  }

  const statusCount = (id) => {
    if (id === 'pending') return counts.pending ?? 0;
    if (id === 'organized') return counts.organized ?? 0;
    return counts.total ?? 0;
  };

  return (
    <main id="main-content" className="shell shell--dashboard inbox-shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Universal inbox</p>
          <h1>
            Your <em className="heading-accent">inbox</em>
          </h1>
          <p className="muted inbox-header__subtitle">
            Capture notes, tasks, links, ideas and files in one place — then organize when ready.
          </p>
        </div>
        <div className="profile-header-actions">
          <WorkspaceSwitcher variant="compact" />
          <NotificationBell />
          <Link className="ghost button-link" to="/">
            Back to notes
          </Link>
          <Link className="ghost button-link" to="/tasks">
            Tasks
          </Link>
        </div>
      </header>

      <InboxComposer autoFocus={captureRequested} onCreated={handleCreated} />

      <section className="inbox-workspace" aria-label="Inbox items">
        <div className="inbox-toolbar">
          <div className="inbox-status-tabs" role="tablist" aria-label="Inbox status">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={status === tab.id}
                className={`inbox-status-tab${status === tab.id ? ' inbox-status-tab--active' : ''}`}
                onClick={() => setStatus(tab.id)}
              >
                <span>{tab.label}</span>
                <span className="inbox-status-tab__count">{statusCount(tab.id)}</span>
              </button>
            ))}
          </div>

          <div className="inbox-filters">
            <label className="visually-hidden" htmlFor="inbox-search">
              Search inbox
            </label>
            <div className="inbox-search">
              <SearchIcon size={17} aria-hidden="true" />
              <input
                id="inbox-search"
                type="search"
                value={search}
                placeholder="Search inbox…"
                onChange={(event) => setSearch(event.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="inbox-search__clear"
                  aria-label="Clear inbox search"
                  onClick={() => setSearch('')}
                >
                  <CloseIcon size={14} />
                </button>
              )}
            </div>

            <label className="visually-hidden" htmlFor="inbox-type-filter">
              Filter by type
            </label>
            <select
              id="inbox-type-filter"
              className="inbox-type-filter"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              <option value="">All types</option>
              {TYPE_OPTIONS.map((value) => (
                <option key={value} value={value}>
                  {INBOX_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="visually-hidden" role="status" aria-live="polite">
          {loading
            ? 'Loading inbox'
            : `${items.length} ${items.length === 1 ? 'item' : 'items'} shown`}
        </p>

        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}

        {loading && items.length === 0 && !error && (
          <p className="muted inbox-loading" role="status">
            Loading inbox…
          </p>
        )}

        {!loading && !error && items.length === 0 && (
          <EmptyState
            icon={<InboxIcon size={26} />}
            title={
              status === 'pending'
                ? 'Inbox zero'
                : status === 'organized'
                  ? 'Nothing organized yet'
                  : 'No inbox items'
            }
            description={
              status === 'pending'
                ? 'Capture a note, task, link, idea or file above — it will wait here until you are ready.'
                : 'When you save a capture as a note or task, its history will appear here.'
            }
          />
        )}

        {items.length > 0 && (
          <div className="inbox-list">
            {items.map((item) => (
              <InboxItemCard
                key={item.id}
                item={item}
                busy={busyId === item.id}
                onOrganize={handleOrganize}
                onUpdate={handleUpdate}
                onDelete={setPendingDelete}
                onOpenTarget={handleOpenTarget}
              />
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete inbox item?"
        message={
          pendingDelete
            ? `“${pendingDelete.title || INBOX_TYPE_LABELS[pendingDelete.type] || 'This capture'}” will be removed from your inbox. Anything already saved as a note or task stays in MemoSpace.`
            : ''
        }
        confirmLabel={deleting ? 'Deleting…' : 'Delete'}
        onCancel={() => {
          if (!deleting) setPendingDelete(null);
        }}
        onConfirm={confirmDelete}
      />
    </main>
  );
}
