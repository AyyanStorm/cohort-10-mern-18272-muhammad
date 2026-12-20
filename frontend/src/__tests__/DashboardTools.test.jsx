import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { listNotes } from '../api/notes.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import { SocketContext } from '../context/SocketContext.jsx';
import Dashboard from '../pages/Dashboard.jsx';

jest.mock('../api/auth.js', () => ({
  loginRequest: jest.fn(),
  signupRequest: jest.fn(),
  logoutRequest: jest.fn(),
}));
jest.mock('../api/users.js', () => ({ fetchMe: jest.fn() }));
jest.mock('../api/notes.js', () => ({
  listNotes: jest.fn(),
  deleteNote: jest.fn(),
  updateNote: jest.fn(),
  restoreNote: jest.fn(),
  permanentlyDeleteNote: jest.fn(),
  getNoteCounts: jest.fn().mockResolvedValue({
    all: 1,
    recent: 1,
    pinned: 0,
    favorites: 0,
    archive: 0,
    trash: 0,
  }),
}));
jest.mock('../api/categories.js', () => ({
  listCategories: jest.fn().mockResolvedValue([]),
  createCategory: jest.fn(),
  renameCategory: jest.fn(),
  deleteCategory: jest.fn(),
}));
jest.mock('../api/tags.js', () => ({
  listTags: jest.fn().mockResolvedValue({ tags: [] }),
  createTag: jest.fn(),
  renameTag: jest.fn(),
  deleteTag: jest.fn(),
}));
jest.mock('../api/searches.js', () => ({
  listSavedSearches: jest.fn().mockResolvedValue([]),
  createSavedSearch: jest.fn(),
  deleteSavedSearch: jest.fn().mockResolvedValue(undefined),
  listSearchHistory: jest.fn().mockResolvedValue([]),
  recordSearchHistory: jest.fn().mockResolvedValue({}),
  clearSearchHistory: jest.fn().mockResolvedValue(undefined),
  getSearchSuggestions: jest.fn().mockResolvedValue([]),
}));
jest.mock('../api/tasks.js', () => ({
  getTaskSummary: jest.fn().mockResolvedValue({
    counts: {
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
    },
    completionRate: 0,
    upcomingTasks: [],
  }),
}));

const NOTE = { id: 1, title: 'Alpha', content: '<p>hello</p>', updated_at: '2026-01-01T00:00:00Z' };

async function openSearch(user) {
  await user.click(screen.getByRole('button', { name: 'Search notes' }));
  return screen.getByLabelText('Search notes');
}

function renderDashboard({ socket = null } = {}) {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <SocketContext.Provider value={{ socket }}>
          <Dashboard />
        </SocketContext.Provider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

function createSocket() {
  const handlers = {};
  return {
    on: (event, handler) => {
      handlers[event] = handler;
    },
    off: (event) => {
      delete handlers[event];
    },
    emitLocal: (event, payload) => handlers[event]?.(payload),
    handlers,
  };
}

describe('Dashboard tools', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
    listNotes.mockResolvedValue({ notes: [NOTE], pagination: {} });
  });

  it('does not show export, import or refresh controls on the dashboard', async () => {
    renderDashboard();
    await screen.findByText('Alpha');

    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Import' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refresh' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Import notes file')).not.toBeInTheDocument();
  });

  it('switches notes between grid and list view with a segmented control and remembers the choice', async () => {
    const user = userEvent.setup();
    const { container } = renderDashboard();
    await screen.findByText('Alpha');

    const gridButton = screen.getByRole('button', { name: 'Grid view' });
    expect(gridButton).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.notes-grid')).toHaveClass('notes-grid--grid');

    await user.click(screen.getByRole('button', { name: 'Switch to list view' }));

    expect(screen.getByRole('button', { name: 'List view' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Switch to grid view' })).toBeInTheDocument();
    expect(container.querySelector('.notes-grid')).toHaveClass('notes-grid--list');
    expect(window.localStorage.getItem('notes-view')).toBe('list');

    await user.click(screen.getByRole('button', { name: 'Switch to grid view' }));

    expect(screen.getByRole('button', { name: 'Grid view' })).toHaveAttribute('aria-pressed', 'true');
    expect(container.querySelector('.notes-grid')).toHaveClass('notes-grid--grid');
    expect(window.localStorage.getItem('notes-view')).toBe('grid');
  });

  it('restores the saved list view on load', async () => {
    window.localStorage.setItem('notes-view', 'list');
    const { container } = renderDashboard();
    await screen.findByText('Alpha');

    expect(screen.getByRole('button', { name: 'Switch to grid view' })).toBeInTheDocument();
    expect(container.querySelector('.notes-grid')).toHaveClass('notes-grid--list');
  });

  it('applies realtime socket updates to the list', async () => {
    const socket = createSocket();
    renderDashboard({ socket });
    await screen.findByText('Alpha');

    socket.emitLocal('note:created', {
      note: { id: 2, title: 'From another tab', content: '<p>live</p>' },
    });

    expect(await screen.findByText('From another tab')).toBeInTheDocument();

    socket.emitLocal('note:updated', {
      note: { id: 2, title: 'Renamed remotely', content: '<p>live</p>' },
    });
    expect(await screen.findByText('Renamed remotely')).toBeInTheDocument();

    socket.emitLocal('note:deleted', { id: 2 });
    await waitFor(() => expect(screen.queryByText('Renamed remotely')).not.toBeInTheDocument());
  });

  it('sends search terms to the API after debouncing', async () => {
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Alpha');

    await user.type(await openSearch(user), 'roadmap');

    await waitFor(
      () =>
        expect(listNotes).toHaveBeenLastCalledWith(
          expect.objectContaining({ search: 'roadmap', sort: 'updated' }),
        ),
      { timeout: 2000 },
    );
  });
});
