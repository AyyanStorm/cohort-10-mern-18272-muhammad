import { useMemo, useState } from 'react';

import {
  ArchiveIcon,
  BellIcon,
  CalendarIcon,
  CheckSquareIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CloseIcon,
  ClockIcon,
  CommandIcon,
  FileTextIcon,
  FolderIcon,
  InboxIcon,
  KeyboardIcon,
  LinkIcon,
  LockIcon,
  PencilIcon,
  PinIcon,
  SparklesIcon,
  StarIcon,
  TagIcon,
  TrashIcon,
} from './Icons.jsx';
import { buildFolderTree, flattenFolderTree } from '../utils/folders.js';
import {
  folderIconStyle,
  isPresetFolderIcon,
  safeColor,
  safeIcon,
} from '../utils/customization.js';
import FolderGlyph from './FolderGlyph.jsx';
import WorkspaceSwitcher from './WorkspaceSwitcher.jsx';
import { useEscapeClose } from '../utils/useEscapeClose.js';

function Count({ value }) {
  return <span className="nav-item__count">{value ?? 0}</span>;
}

function FolderMark({ folder }) {
  const icon = safeIcon(folder.icon);
  const style = folderIconStyle(safeColor(folder.color));
  if (icon && isPresetFolderIcon(icon)) {
    return <FolderGlyph name={icon} size={16} style={style} />;
  }
  if (icon) {
    return (
      <span className="sidebar-folder-emoji" aria-hidden="true">
        {icon}
      </span>
    );
  }
  return <FolderIcon size={16} style={style} />;
}

function FolderFlags({ folder }) {
  if (!folder.pinned && !folder.favorite) return null;
  return (
    <span className="sidebar-folder-flags">
      {folder.pinned && (
        <span className="sidebar-folder-flag" title="Pinned">
          <PinIcon size={12} filled />
          <span className="visually-hidden">Pinned</span>
        </span>
      )}
      {folder.favorite && (
        <span className="sidebar-folder-flag" title="Favorite">
          <StarIcon size={12} filled />
          <span className="visually-hidden">Favorite</span>
        </span>
      )}
    </span>
  );
}

export default function Sidebar({
  open,
  onClose,
  section,
  counts = {},
  categories = [],
  tags = [],
  quickLinks = [],
  onManageQuickLinks,
  activeCategoryId,
  activeTagId,
  onSelectSection,
  onSelectCategory,
  onSelectTag,
  onManageCategories,
  onManageTags,
  onOpenShortcuts,
  onOpenInbox,
  inboxCount,
  onOpenTasks,
  onOpenProjects,
  onOpenKnowledge,
  onOpenAi,
  onOpenProductivity,
  onOpenFiles,
  onOpenClips,
  onOpenCalendar,
  tasksCount,
  onNavigateNotifications,
  unreadCount,
  userRole,
  onOpenAdmin,
}) {
  const canAdmin = ['moderator', 'admin', 'super_admin'].includes(userRole);
  useEscapeClose(Boolean(open), onClose);
  function choose(action) {
    action();
    onClose();
  }

  const [collapsed, setCollapsed] = useState(() => new Set());
  const [collapsedTags, setCollapsedTags] = useState(() => new Set());
  const folderTree = useMemo(() => buildFolderTree(categories), [categories]);
  const tagTree = useMemo(() => buildFolderTree(tags), [tags]);
  const pinnedFolders = useMemo(
    () => flattenFolderTree(folderTree).filter((folder) => folder.pinned),
    [folderTree],
  );

  function toggleFolder(folderId) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(folderId)) next.delete(folderId);
      else next.add(folderId);
      return next;
    });
  }

  function renderFolders(nodes, depth = 0) {
    return nodes.map((category) => {
      const active = section === 'all' && activeCategoryId === category.id;
      const hasChildren = category.children.length > 0;
      const isCollapsed = collapsed.has(category.id);
      return (
        <li key={category.id}>
          <div className="sidebar-folder-row" style={{ paddingLeft: `${depth * 14}px` }}>
            {hasChildren ? (
              <button
                type="button"
                className="sidebar-folder-toggle"
                aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${category.name}`}
                aria-expanded={!isCollapsed}
                onClick={() => toggleFolder(category.id)}
              >
                {isCollapsed ? <ChevronRightIcon size={14} /> : <ChevronDownIcon size={14} />}
              </button>
            ) : (
              <span className="sidebar-folder-toggle sidebar-folder-toggle--spacer" aria-hidden="true" />
            )}
            <button
              type="button"
              className={`nav-item nav-item--sub${active ? ' nav-item--active' : ''}`}
              aria-current={active ? 'page' : undefined}
              aria-pressed={active}
              onClick={() => choose(() => onSelectCategory(category.id))}
            >
              <FolderMark folder={category} />
              <span className="nav-item__label">{category.name}</span>
              <FolderFlags folder={category} />
              <Count value={category.noteCount} />
            </button>
          </div>
          {hasChildren && !isCollapsed && (
            <ul className="sidebar-nav__list sidebar-nav__list--nested">
              {renderFolders(category.children, depth + 1)}
            </ul>
          )}
        </li>
      );
    });
  }

  function toggleTag(tagId) {
    setCollapsedTags((previous) => {
      const next = new Set(previous);
      if (next.has(tagId)) next.delete(tagId);
      else next.add(tagId);
      return next;
    });
  }

  function renderTags(nodes, depth = 0) {
    return nodes.map((tag) => {
      const active = section === 'all' && activeTagId === tag.id;
      const hasChildren = tag.children.length > 0;
      const isCollapsed = collapsedTags.has(tag.id);
      return (
        <li key={tag.id}>
          <div className="sidebar-folder-row" style={{ paddingLeft: `${depth * 14}px` }}>
            {hasChildren ? (
              <button
                type="button"
                className="sidebar-folder-toggle"
                aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${tag.name}`}
                aria-expanded={!isCollapsed}
                onClick={() => toggleTag(tag.id)}
              >
                {isCollapsed ? <ChevronRightIcon size={14} /> : <ChevronDownIcon size={14} />}
              </button>
            ) : (
              <span className="sidebar-folder-toggle sidebar-folder-toggle--spacer" aria-hidden="true" />
            )}
            <button
              type="button"
              className={`nav-item nav-item--sub${active ? ' nav-item--active' : ''}`}
              aria-current={active ? 'page' : undefined}
              aria-pressed={active}
              onClick={() => choose(() => onSelectTag(tag.id))}
            >
              <TagIcon size={16} style={folderIconStyle(safeColor(tag.color))} />
              <span className="nav-item__label">{tag.name}</span>
              <Count value={tag.noteCount} />
            </button>
          </div>
          {hasChildren && !isCollapsed && (
            <ul className="sidebar-nav__list sidebar-nav__list--nested">
              {renderTags(tag.children, depth + 1)}
            </ul>
          )}
        </li>
      );
    });
  }

  const allNotesActive =
    section === 'all' && !activeCategoryId && !activeTagId;

  return (
    <aside
      id="notes-navigation"
      className={`sidebar sidebar--nav${open ? ' sidebar--open' : ''}`}
      aria-label="Notes navigation"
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

      <nav className="sidebar-nav" aria-label="Main">
        <p className="sidebar-nav__heading">Main</p>
        <ul className="sidebar-nav__list">
          {onOpenInbox && (
            <li>
              <button type="button" className="nav-item" onClick={() => choose(onOpenInbox)}>
                <InboxIcon size={18} />
                <span className="nav-item__label">Inbox</span>
                <Count value={inboxCount} />
              </button>
            </li>
          )}
          {onOpenTasks && (
            <li>
              <button
                type="button"
                className="nav-item"
                onClick={() => choose(onOpenTasks)}
              >
                <CheckSquareIcon size={18} />
                <span className="nav-item__label">Tasks</span>
                <Count value={tasksCount} />
              </button>
            </li>
          )}
          {onOpenProjects && (
            <li>
              <button
                type="button"
                className="nav-item"
                onClick={() => choose(onOpenProjects)}
              >
                <FolderIcon size={18} />
                <span className="nav-item__label">Project boards</span>
              </button>
            </li>
          )}
          {onOpenClips && (
            <button type="button" className="nav-item" onClick={() => choose(onOpenClips)}>
              <span className="nav-item__label">Web clips</span>
            </button>
          )}
          {onOpenFiles && (
            <button type="button" className="nav-item" onClick={() => choose(onOpenFiles)}>
              <span className="nav-item__label">Files & documents</span>
            </button>
          )}
          {onOpenAi && (
            <button type="button" className="nav-item" onClick={() => choose(onOpenAi)}>
              <SparklesIcon size={18} />
              <span className="nav-item__label">AI Studio</span>
            </button>
          )}
          {onOpenProductivity && (
            <button
              type="button"
              className="nav-item"
              onClick={() => choose(onOpenProductivity)}
            >
              <span className="nav-item__label">Productivity</span>
            </button>
          )}
          {onOpenKnowledge && (
            <li>
              <button
                type="button"
                className="nav-item"
                onClick={() => choose(onOpenKnowledge)}
              >
                <FileTextIcon size={18} />
                <span className="nav-item__label">Knowledge hub</span>
              </button>
            </li>
          )}
          {onOpenCalendar && (
            <li>
              <button
                type="button"
                className="nav-item"
                onClick={() => choose(onOpenCalendar)}
              >
                <CalendarIcon size={18} />
                <span className="nav-item__label">Calendar</span>
              </button>
            </li>
          )}
          {canAdmin && onOpenAdmin && (
            <li>
              <button type="button" className="nav-item" onClick={() => choose(onOpenAdmin)}>
                <LockIcon size={18} />
                <span className="nav-item__label">Admin</span>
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
              className={`nav-item${allNotesActive ? ' nav-item--active' : ''}`}
              aria-current={allNotesActive ? 'page' : undefined}
              onClick={() => choose(() => onSelectSection('all'))}
            >
              <FileTextIcon size={18} />
              <span className="nav-item__label">All Notes</span>
              <Count value={counts.all} />
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item${section === 'pinned' && !activeCategoryId && !activeTagId ? ' nav-item--active' : ''}`}
              aria-current={
                section === 'pinned' && !activeCategoryId && !activeTagId ? 'page' : undefined
              }
              onClick={() => choose(() => onSelectSection('pinned'))}
            >
              <PinIcon size={18} />
              <span className="nav-item__label">Pinned</span>
              <Count value={counts.pinned} />
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item${section === 'favorites' && !activeCategoryId && !activeTagId ? ' nav-item--active' : ''}`}
              aria-current={
                section === 'favorites' && !activeCategoryId && !activeTagId
                  ? 'page'
                  : undefined
              }
              onClick={() => choose(() => onSelectSection('favorites'))}
            >
              <StarIcon size={18} />
              <span className="nav-item__label">Favorites</span>
              <Count value={counts.favorites} />
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item${section === 'recent' && !activeCategoryId && !activeTagId ? ' nav-item--active' : ''}`}
              aria-current={
                section === 'recent' && !activeCategoryId && !activeTagId ? 'page' : undefined
              }
              onClick={() => choose(() => onSelectSection('recent'))}
            >
              <ClockIcon size={18} />
              <span className="nav-item__label">Recently Updated</span>
              <Count value={counts.recent ?? counts.all} />
            </button>
          </li>
          <li>
            <button
              type="button"
              className={`nav-item${section === 'viewed' && !activeCategoryId && !activeTagId ? ' nav-item--active' : ''}`}
              aria-current={
                section === 'viewed' && !activeCategoryId && !activeTagId ? 'page' : undefined
              }
              onClick={() => choose(() => onSelectSection('viewed'))}
            >
              <ClockIcon size={18} />
              <span className="nav-item__label">Recently Viewed</span>
              <Count value={counts.viewed ?? 0} />
            </button>
          </li>
        </ul>
      </nav>

      <nav className="sidebar-nav" aria-label="Organization">
        <p className="sidebar-nav__heading">Organization</p>

        {onManageQuickLinks && (
          <div className="sidebar-nav__group sidebar-nav__quick-links">
            <div className="sidebar-nav__group-head">
              <span className="sidebar-nav__group-label">
                <LinkIcon size={15} />
                Quick access
              </span>
              <button
                type="button"
                className="sidebar-nav__group-action"
                aria-label="Manage quick links"
                title="Manage quick links"
                onClick={() => {
                  onManageQuickLinks();
                  onClose();
                }}
              >
                <PencilIcon size={14} />
              </button>
            </div>
            {quickLinks.length === 0 ? (
              <p className="sidebar-nav__empty">Add shortcuts to sites you use often.</p>
            ) : (
              <ul className="sidebar-nav__list">
                {quickLinks.map((link) => (
                  <li key={link.id}>
                    <a
                      className="nav-item nav-item--link"
                      href={link.url}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      <LinkIcon size={16} />
                      <span className="nav-item__label">{link.label}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {pinnedFolders.length > 0 && (
          <div className="sidebar-nav__group sidebar-nav__quick-access">
            <div className="sidebar-nav__group-head">
              <span className="sidebar-nav__group-label">
                <PinIcon size={15} />
                Pinned folders
              </span>
            </div>
            <ul className="sidebar-nav__list">
              {pinnedFolders.map((folder) => {
                const active = section === 'all' && activeCategoryId === folder.id;
                return (
                  <li key={folder.id}>
                    <button
                      type="button"
                      className={`nav-item nav-item--sub${
                        active ? ' nav-item--active' : ''
                      }`}
                      aria-current={active ? 'page' : undefined}
                      aria-pressed={active}
                      title={folder.path}
                      onClick={() => choose(() => onSelectCategory(folder.id))}
                    >
                      <FolderMark folder={folder} />
                      <span className="nav-item__label">{folder.name}</span>
                      <Count value={folder.noteCount} />
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        <div className="sidebar-nav__group">
          <div className="sidebar-nav__group-head">
            <span className="sidebar-nav__group-label">
              <FolderIcon size={16} />
              Categories
            </span>
            <button
              type="button"
              className="sidebar-nav__manage"
              aria-label="Manage categories"
              title="Manage categories"
              onClick={onManageCategories}
            >
              <PencilIcon size={15} />
            </button>
          </div>
          {categories.length === 0 ? (
            <p className="sidebar-nav__empty">No categories yet</p>
          ) : (
            <ul className="sidebar-nav__list">{renderFolders(folderTree)}</ul>
          )}
        </div>

        <div className="sidebar-nav__group">
          <div className="sidebar-nav__group-head">
            <span className="sidebar-nav__group-label">
              <TagIcon size={16} />
              Tags
            </span>
            <button
              type="button"
              className="sidebar-nav__manage"
              aria-label="Manage tags"
              title="Manage tags"
              onClick={onManageTags}
            >
              <PencilIcon size={15} />
            </button>
          </div>
          {tags.length === 0 ? (
            <p className="sidebar-nav__empty">No tags yet. Add tags from a note.</p>
          ) : (
            <ul className="sidebar-nav__list">{renderTags(tagTree)}</ul>
          )}
        </div>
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
