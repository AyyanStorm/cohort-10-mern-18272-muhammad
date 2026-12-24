import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import {
  BriefcaseIcon,
  CalendarIcon,
  CheckSquareIcon,
  FileTextIcon,
  InboxIcon,
  LightbulbIcon,
  LinkIcon,
  MoreHorizontalIcon,
  PaperclipIcon,
  RepeatIcon,
  SparklesIcon,
  UserIcon,
} from './Icons.jsx';

const PRIMARY_ITEMS = [
  {
    id: 'notes',
    label: 'Notes',
    to: '/',
    icon: FileTextIcon,
    isActive: (pathname) => pathname === '/' || pathname.startsWith('/notes/'),
  },
  {
    id: 'tasks',
    label: 'Tasks',
    to: '/tasks',
    icon: CheckSquareIcon,
    isActive: (pathname) => pathname === '/tasks' || pathname.startsWith('/tasks/'),
  },
  {
    id: 'projects',
    label: 'Projects',
    to: '/projects',
    icon: BriefcaseIcon,
    isActive: (pathname) => pathname === '/projects' || pathname.startsWith('/projects/'),
  },
  {
    id: 'calendar',
    label: 'Calendar',
    to: '/calendar',
    icon: CalendarIcon,
    isActive: (pathname) => pathname === '/calendar' || pathname.startsWith('/calendar/'),
  },
];

const MORE_ITEMS = [
  {
    id: 'inbox',
    label: 'Inbox',
    to: '/inbox',
    icon: InboxIcon,
    isActive: (pathname) => pathname.startsWith('/inbox'),
  },
  {
    id: 'ai',
    label: 'AI Studio',
    to: '/ai',
    icon: SparklesIcon,
    isActive: (pathname) => pathname.startsWith('/ai'),
  },
  {
    id: 'knowledge',
    label: 'Knowledge',
    to: '/knowledge',
    icon: LightbulbIcon,
    isActive: (pathname) => pathname.startsWith('/knowledge'),
  },
  {
    id: 'files',
    label: 'Files',
    to: '/files',
    icon: PaperclipIcon,
    isActive: (pathname) => pathname.startsWith('/files'),
  },
  {
    id: 'automations',
    label: 'Automations',
    to: '/automations',
    icon: RepeatIcon,
    isActive: (pathname) => pathname.startsWith('/automations'),
  },
  {
    id: 'integrations',
    label: 'Integrations',
    to: '/integrations',
    icon: LinkIcon,
    isActive: (pathname) => pathname.startsWith('/integrations'),
  },
  {
    id: 'team',
    label: 'Team workspace',
    to: '/team',
    icon: BriefcaseIcon,
    isActive: (pathname) => pathname.startsWith('/team'),
  },
  {
    id: 'profile',
    label: 'Profile & settings',
    to: '/profile',
    icon: UserIcon,
    isActive: (pathname) => pathname.startsWith('/profile'),
  },
];

const SECONDARY_PREFIXES = [
  '/inbox',
  '/ai',
  '/knowledge',
  '/files',
  '/automations',
  '/integrations',
  '/team',
  '/profile',
  '/clips',
  '/views',
  '/databases',
  '/productivity',
  '/data',
  '/notifications',
];

function isSecondaryRoute(pathname) {
  return SECONDARY_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Mobile-only frosted-glass bottom navigation. Rendered inside the protected
 * app chrome so it never appears on auth or public share screens.
 */
export default function MobileBottomNav() {
  const location = useLocation();
  const { pathname } = location;
  const [openPath, setOpenPath] = useState(null);
  const moreOpen = openPath === pathname;
  const moreActive = moreOpen || isSecondaryRoute(pathname);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpenPath(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [moreOpen]);

  const closeMore = () => setOpenPath(null);

  return (
    <>
      {moreOpen && (
        <div
          className="mobile-bottom-nav__scrim"
          aria-hidden="true"
          onClick={closeMore}
        />
      )}

      {moreOpen && (
        <div
          id="mobile-more-menu"
          className="mobile-more-sheet"
          role="menu"
          aria-label="More destinations"
        >
          <div className="mobile-more-sheet__head">
            <span className="mobile-more-sheet__eyebrow">MemoSpace</span>
            <strong className="mobile-more-sheet__title">More</strong>
          </div>
          <div className="mobile-more-sheet__grid">
            {MORE_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.isActive(pathname);
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  role="menuitem"
                  className={`mobile-more-sheet__item${active ? ' mobile-more-sheet__item--active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={closeMore}
                >
                  <Icon size={19} strokeWidth={active ? 2.35 : 1.9} aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      <nav className="mobile-bottom-nav" aria-label="Primary mobile navigation">
        {PRIMARY_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.isActive(pathname);
          return (
            <Link
              key={item.id}
              to={item.to}
              className={`mobile-bottom-nav__item${active ? ' mobile-bottom-nav__item--active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={closeMore}
            >
              <span className="mobile-bottom-nav__icon">
                <Icon size={21} strokeWidth={active ? 2.4 : 1.85} aria-hidden="true" />
              </span>
              <span className="mobile-bottom-nav__label">{item.label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          className={`mobile-bottom-nav__item mobile-bottom-nav__item--more${moreActive ? ' mobile-bottom-nav__item--active' : ''}`}
          aria-label="More destinations"
          aria-haspopup="menu"
          aria-expanded={moreOpen}
          aria-controls="mobile-more-menu"
          onClick={() => setOpenPath(moreOpen ? null : pathname)}
        >
          <span className="mobile-bottom-nav__icon">
            <MoreHorizontalIcon size={21} strokeWidth={moreActive ? 2.4 : 1.85} aria-hidden="true" />
          </span>
          <span className="mobile-bottom-nav__label">More</span>
        </button>
      </nav>
    </>
  );
}
