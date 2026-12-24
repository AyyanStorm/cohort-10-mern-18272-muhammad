import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useLocation, useNavigate } from 'react-router-dom';

import CommandPalette from './CommandPalette.jsx';
import MobileBottomNav from './MobileBottomNav.jsx';
import OfflineStatus from './OfflineStatus.jsx';
import QuickAddDialog from './QuickAddDialog.jsx';
import ShortcutsDialog from './ShortcutsDialog.jsx';
import {
  BellIcon,
  CalendarIcon,
  CheckSquareIcon,
  FileTextIcon,
  InboxIcon,
  KeyboardIcon,
  MoonIcon,
  PlusIcon,
  SparklesIcon,
  SunIcon,
  UserIcon,
} from './Icons.jsx';
import { getStoredTheme, resolveTheme, setThemeChoice } from '../utils/theme.js';

function routeLabel(pathname) {
  if (pathname === '/') return 'Notes';
  if (pathname.startsWith('/notes/new')) return 'New note';
  if (pathname.startsWith('/notes/')) return 'Edit note';
  if (pathname.startsWith('/tasks')) return 'Tasks';
  if (pathname.startsWith('/projects')) return 'Projects';
  if (pathname.startsWith('/databases')) return 'Databases';
  if (pathname.startsWith('/data')) return 'Import & export';
  if (pathname.startsWith('/clips')) return 'Web clips';
  if (pathname.startsWith('/files')) return 'Files';
  if (pathname.startsWith('/views')) return 'Views and search';
  if (pathname.startsWith('/productivity')) return 'Productivity';
  if (pathname.startsWith('/knowledge/graph')) return 'Note graph';
  if (pathname.startsWith('/knowledge/canvas')) return 'Canvas';
  if (pathname.startsWith('/knowledge')) return 'Knowledge';
  if (pathname.startsWith('/calendar')) return 'Calendar';
  if (pathname.startsWith('/inbox')) return 'Inbox';
  if (pathname.startsWith('/notifications')) return 'Notifications';
  if (pathname.startsWith('/ai')) return 'AI Studio';
  if (pathname.startsWith('/profile')) return 'Profile';
  return 'MemoSpace';
}

/**
 * Protected-app chrome that follows every authenticated page: command palette,
 * global quick add, keyboard shortcut dialog, skip link and route announcer.
 */
export default function AppChrome() {
  const navigate = useNavigate();
  const location = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickAdd, setQuickAdd] = useState(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [themeName, setThemeName] = useState(() => resolveTheme(getStoredTheme()));

  const pageLabel = routeLabel(location.pathname);

  useEffect(() => {
    document.title = `${pageLabel} · MemoSpace`;
  }, [pageLabel]);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      setQuickAdd(null);
      setPaletteOpen((open) => !open);
    };
    const onOpenPalette = () => {
      setQuickAdd(null);
      setPaletteOpen(true);
    };
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('memospace:open-command-palette', onOpenPalette);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('memospace:open-command-palette', onOpenPalette);
    };
  }, []);

  const closePalette = useCallback(() => setPaletteOpen(false), []);
  const closeQuickAdd = useCallback(() => setQuickAdd(null), []);

  const openQuickAdd = useCallback((kind = 'note', title = '') => {
    setPaletteOpen(false);
    setQuickAdd({ kind, title });
  }, []);

  const openShortcuts = useCallback(() => setShortcutsOpen(true), []);

  const handleToggleTheme = useCallback(() => {
    const next = themeName === 'dark' ? 'light' : 'dark';
    setThemeChoice(next, { animateDark: true });
    setThemeName(next);
    toast.success(`Switched to ${next} theme`);
  }, [themeName]);

  const openNote = useCallback(
    (note) => {
      if (note?.id) navigate(`/notes/${note.id}`);
    },
    [navigate],
  );

  const commands = useMemo(
    () => [
      {
        id: 'new-note',
        group: 'Create',
        label: 'New note',
        hint: 'Open a blank note editor',
        shortcut: 'N',
        icon: <FileTextIcon size={17} />,
        keywords: ['write', 'compose', 'capture'],
        run: () => navigate('/notes/new'),
      },
      {
        id: 'quick-note',
        group: 'Create',
        label: 'Quick add note',
        hint: 'Title and optional body',
        icon: <PlusIcon size={17} />,
        keywords: ['capture', 'quick', 'new'],
        run: () => openQuickAdd('note'),
      },
      {
        id: 'quick-task',
        group: 'Create',
        label: 'Quick add task',
        hint: 'Title, priority and due date',
        icon: <CheckSquareIcon size={17} />,
        keywords: ['todo', 'quick', 'new'],
        run: () => openQuickAdd('task'),
      },
      {
        id: 'quick-event',
        group: 'Create',
        label: 'Quick add event',
        hint: 'All-day event on a date',
        icon: <CalendarIcon size={17} />,
        keywords: ['calendar', 'quick', 'new'],
        run: () => openQuickAdd('event'),
      },
      {
        id: 'go-notes',
        group: 'Go to',
        label: 'Notes',
        hint: 'All notes and folders',
        icon: <FileTextIcon size={17} />,
        keywords: ['dashboard', 'home', 'folders'],
        run: () => navigate('/'),
      },
      {
        id: 'capture-inbox',
        group: 'Create',
        label: 'Capture to inbox',
        hint: 'Note, task, link, idea or file before organizing',
        icon: <InboxIcon size={17} />,
        keywords: ['inbox', 'capture', 'link', 'idea', 'file', 'save'],
        run: () => navigate('/inbox?capture=1'),
      },
      {
        id: 'go-inbox',
        group: 'Go to',
        label: 'Inbox',
        hint: 'Captures waiting to be organized',
        icon: <InboxIcon size={17} />,
        keywords: ['inbox', 'triage', 'captures'],
        run: () => navigate('/inbox'),
      },
      {
        id: 'go-tasks',
        group: 'Go to',
        label: 'Tasks',
        hint: 'Task board and lists',
        icon: <CheckSquareIcon size={17} />,
        keywords: ['todo', 'kanban', 'board'],
        run: () => navigate('/tasks'),
      },
      {
        id: 'go-calendar',
        group: 'Go to',
        label: 'Calendar',
        hint: 'Events and agenda',
        icon: <CalendarIcon size={17} />,
        keywords: ['events', 'schedule', 'agenda'],
        run: () => navigate('/calendar'),
      },
      {
        id: 'go-databases',
        group: 'Go to',
        label: 'Databases',
        hint: 'Custom databases with typed columns and table, board, calendar or gallery views',
        icon: <FileTextIcon size={17} />,
        keywords: ['database', 'table', 'board', 'crm', 'tracker', 'rows'],
        run: () => navigate('/databases'),
      },
      {
        id: 'go-ai',
        group: 'Go to',
        label: 'AI Studio',
        hint: 'Writing assistant, ask your notes, study tools and document chat',
        icon: <SparklesIcon size={17} />,
        keywords: ['ai', 'assistant', 'summary', 'flashcards', 'ask', 'chat'],
        run: () => navigate('/ai'),
      },
      {
        id: 'go-notifications',
        group: 'Go to',
        label: 'Notifications',
        hint: 'Reminders and updates',
        icon: <BellIcon size={17} />,
        keywords: ['alerts', 'reminders', 'inbox'],
        run: () => navigate('/notifications'),
      },
      {
        id: 'go-profile',
        group: 'Go to',
        label: 'Profile and settings',
        hint: 'Account, theme, preferences, data',
        icon: <UserIcon size={17} />,
        keywords: ['account', 'settings', 'theme', 'export'],
        run: () => navigate('/profile'),
      },
      {
        id: 'toggle-theme',
        group: 'Preferences',
        label: themeName === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        hint: 'Change the interface theme',
        icon: themeName === 'dark' ? <SunIcon size={17} /> : <MoonIcon size={17} />,
        keywords: ['appearance', 'dark', 'light', 'color'],
        run: handleToggleTheme,
      },
      {
        id: 'shortcuts',
        group: 'Preferences',
        label: 'Keyboard shortcuts',
        hint: 'See every shortcut',
        shortcut: '?',
        icon: <KeyboardIcon size={17} />,
        keywords: ['keys', 'help', 'accessibility'],
        run: openShortcuts,
      },
    ],
    [navigate, openQuickAdd, handleToggleTheme, openShortcuts, themeName],
  );

  const isEditor = location.pathname.startsWith('/notes/');
  const hideFabOnMobile = location.pathname !== '/';

  return (
    <>
      <OfflineStatus />
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <div className="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {`Navigated to ${pageLabel}`}
      </div>

      <button
        type="button"
        className={`quick-add-fab${isEditor ? ' quick-add-fab--editor' : ''}${hideFabOnMobile ? ' quick-add-fab--mobile-hidden' : ''}`}
        aria-label="Quick add"
        title="Quick add: new note, task or event"
        onClick={() => openQuickAdd('note')}
      >
        <PlusIcon size={21} aria-hidden="true" />
        <span className="quick-add-fab__label">Quick add</span>
      </button>

      {paletteOpen && (
        <CommandPalette
          commands={commands}
          onClose={closePalette}
          onCreateNote={(title) => openQuickAdd('note', title)}
          onOpenNote={openNote}
        />
      )}

      {quickAdd && (
        <QuickAddDialog
          initialKind={quickAdd.kind}
          initialTitle={quickAdd.title}
          onClose={closeQuickAdd}
          onOpenCommandPalette={() => {
            setQuickAdd(null);
            setPaletteOpen(true);
          }}
        />
      )}

      {shortcutsOpen && (
        <ShortcutsDialog open onClose={() => setShortcutsOpen(false)} />
      )}

      <MobileBottomNav />
    </>
  );
}
