import {
  ArchiveIcon,
  BellIcon,
  CalendarIcon,
  CheckCircleIcon,
  CheckSquareIcon,
  CircleIcon,
  ClockIcon,
  CloseIcon,
  CommandIcon,
  FileTextIcon,
  FolderIcon,
  InboxIcon,
  KeyboardIcon,
  TrashIcon,
} from './Icons.jsx';
import WorkspaceSwitcher from './WorkspaceSwitcher.jsx';
import { useEscapeClose } from '../utils/useEscapeClose.js';

function Count({ value }) {
  return <span className="nav-item__count">{value ?? 0}</span>;
}

export default function TaskSidebar({
  open,
  onClose,
  section,
  statusFilter,
  counts = {},
  onSelectSection,
  onSelectStatus,
  onNavigateNotes,
  onNavigateProjects,
  onNavigateCalendar,
  onNavigateInbox,
  onNavigateNotifications,
  unreadCount,
  onOpenShortcuts,
}) {
  useEscapeClose(Boolean(open), onClose);
  function choose(action) {
    action();
    onClose();
  }

  const allActive = section === 'active' && !statusFilter;

  return (
    <aside
      id="tasks-navigation"
      className={`sidebar sidebar--nav${open ? ' sidebar--open' : ''}`}
      aria-label="Tasks navigation"
    >
      <div className="sidebar__head">
        <h2 className="sidebar__heading">Navigation</h2>
        <button
          type="button"
          className="sidebar__close"
          aria-label="Close navigation"
          onClick={onClose}
        >
          <CloseIcon size={18} />
        </button>
      </div>

      <WorkspaceSwitcher />

      <nav className="sidebar-nav" aria-label="Workspace">
        <p className="sidebar-nav__heading">Workspace</p>
        <ul className="sidebar-nav__list">
          <li>
            <button
              type="button"
              className="nav-item"
              onClick={() => choose(onNavigateNotes)}
            >
              <FileTextIcon size={18} />
              <span className="nav-item__label">Notes</span>
            </button>
          </li>
          {onNavigateProjects && (
            <li>
              <button type="button" className="nav-item" onClick={() => choose(onNavigateProjects)}>
                <FolderIcon size={18} />
                <span className="nav-item__label">Project boards</span>
              </button>
            </li>
          )}
          {onNavigateCalendar && (
            <li>
              <button
                type="button"
                className="nav-item"
                onClick={() => choose(onNavigateCalendar)}
              >
                <CalendarIcon size={18} />
                <span className="nav-item__label">Calendar</span>
              </button>
            </li>
          )}
          {onNavigateInbox && (
            <li>
              <button
                type="button"
                className="nav-item"
                onClick={() => choose(onNavigateInbox)}
              >
                <InboxIcon size={18} />
                <span className="nav-item__label">Inbox</span>
              </button>
            </li>
          )}
          {onNavigateNotifications && (
            <li>
              <button
                type="button"
                className="nav-item"
                onClick={() => choose(onNavigateNotifications)}
              >
                <BellIcon size={18} />
                <span className="nav-item__label">Notifications</span>
                <Count value={unreadCount} />
              </button>
            </li>
          )}
          <li>
            <button
              type="button"
              className={`nav-item${allActive ? ' nav-item--active' : ''}`}
              aria-current={allActive ? 'page' : undefined}
              onClick={() => choose(() => onSelectSection('active'))}
            >
              <CheckSquareIcon size={18} />
              <span className="nav-item__label">All Tasks</span>
              <Count value={counts.active} />
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item${section === 'today' ? ' nav-item--active' : ''}`}
              aria-current={section === 'today' ? 'page' : undefined}
              onClick={() => choose(() => onSelectSection('today'))}
            >
              <ClockIcon size={18} />
              <span className="nav-item__label">Today</span>
              <Count value={counts.today} />
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item${section === 'week' ? ' nav-item--active' : ''}`}
              aria-current={section === 'week' ? 'page' : undefined}
              onClick={() => choose(() => onSelectSection('week'))}
            >
              <CalendarIcon size={18} />
              <span className="nav-item__label">This week</span>
              <Count value={counts.week} />
            </button>
          </li>
        </ul>
      </nav>

      <nav className="sidebar-nav" aria-label="Status">
        <p className="sidebar-nav__heading">Status</p>
        <ul className="sidebar-nav__list">
          <li>
            <button
              type="button"
              className={`nav-item${section === 'active' && statusFilter === 'pending' ? ' nav-item--active' : ''}`}
              aria-current={
                section === 'active' && statusFilter === 'pending' ? 'page' : undefined
              }
              onClick={() => choose(() => onSelectStatus('pending'))}
            >
              <CircleIcon size={18} />
              <span className="nav-item__label">Pending</span>
              <Count value={counts.pending} />
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item${section === 'active' && statusFilter === 'in_progress' ? ' nav-item--active' : ''}`}
              aria-current={
                section === 'active' && statusFilter === 'in_progress' ? 'page' : undefined
              }
              onClick={() => choose(() => onSelectStatus('in_progress'))}
            >
              <ClockIcon size={18} />
              <span className="nav-item__label">In Progress</span>
              <Count value={counts.in_progress} />
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item${section === 'active' && statusFilter === 'completed' ? ' nav-item--active' : ''}`}
              aria-current={
                section === 'active' && statusFilter === 'completed' ? 'page' : undefined
              }
              onClick={() => choose(() => onSelectStatus('completed'))}
            >
              <CheckCircleIcon size={18} />
              <span className="nav-item__label">Completed</span>
              <Count value={counts.completed} />
            </button>
          </li>
        </ul>
      </nav>

      <nav className="sidebar-nav" aria-label="Storage">
        <p className="sidebar-nav__heading">Storage</p>
        <ul className="sidebar-nav__list">
          <li>
            <button
              type="button"
              className={`nav-item${section === 'archive' ? ' nav-item--active' : ''}`}
              aria-current={section === 'archive' ? 'page' : undefined}
              onClick={() => choose(() => onSelectSection('archive'))}
            >
              <ArchiveIcon size={18} />
              <span className="nav-item__label">Archive</span>
              <Count value={counts.archive} />
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item${section === 'trash' ? ' nav-item--active' : ''}`}
              aria-current={section === 'trash' ? 'page' : undefined}
              onClick={() => choose(() => onSelectSection('trash'))}
            >
              <TrashIcon size={18} />
              <span className="nav-item__label">Trash</span>
              <Count value={counts.trash} />
            </button>
          </li>
        </ul>
      </nav>

      <div className="sidebar__footer">
        <button
          type="button"
          className="nav-item nav-item--footer"
          onClick={() => {
            onClose();
            window.dispatchEvent(new CustomEvent('memospace:open-command-palette'));
          }}
        >
          <CommandIcon size={18} />
          <span className="nav-item__label">Command menu</span>
          <kbd className="nav-item__kbd" title="Ctrl or ⌘ + K">
            ⌘K
          </kbd>
        </button>
        <button
          type="button"
          className="nav-item nav-item--footer"
          onClick={() => {
            onClose();
            onOpenShortcuts();
          }}
        >
          <KeyboardIcon size={18} />
          <span className="nav-item__label">Keyboard shortcuts</span>
        </button>
      </div>
    </aside>
  );
}
