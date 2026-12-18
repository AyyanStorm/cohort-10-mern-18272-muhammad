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
}));
jest.mock('../api/tags.js', () => ({
  listTags: jest.fn().mockResolvedValue({ tags: [] }),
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

  it('switches notes between grid and list view with one button and remembers the choice', async () => {
    const user = userEvent.setup();
    const { container } = renderDashboard();
    await screen.findByText('Alpha');

    expect(screen.queryByRole('button', { name: 'Grid view' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'List view' })).not.toBeInTheDocument();
    const toggle = screen.getByRole('button', { name: 'Switch to list view' });
    expect(container.querySelector('.notes-grid')).toHaveClass('notes-grid--grid');

    await user.click(toggle);

    expect(screen.getByRole('button', { name: 'Switch to grid view' })).toBeInTheDocument();
    expect(container.querySelector('.notes-grid')).toHaveClass('notes-grid--list');
    expect(window.localStorage.getItem('notes-view')).toBe('list');

    await user.click(screen.getByRole('button', { name: 'Switch to grid view' }));

    expect(screen.getByRole('button', { name: 'Switch to list view' })).toBeInTheDocument();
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
          expect.objectContaining({ search: 'roadmap', sort: 'newest' }),
        ),
      { timeout: 2000 },
    );
  });
});
