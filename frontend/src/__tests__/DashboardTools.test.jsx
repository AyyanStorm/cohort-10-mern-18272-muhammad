import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { exportNotes, importNotes, listNotes } from '../api/notes.js';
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
  exportNotes: jest.fn(),
  importNotes: jest.fn(),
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

  it('exports notes through the API and triggers a download', async () => {
    exportNotes.mockResolvedValue({ blob: new Blob(['{}']), filename: 'notes-export.json' });
    const createObjectURL = jest.fn(() => 'blob:mock');
    const revokeObjectURL = jest.fn();
    global.URL.createObjectURL = createObjectURL;
    global.URL.revokeObjectURL = revokeObjectURL;
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Alpha');
    await user.click(screen.getByRole('button', { name: 'Export' }));

    expect(exportNotes).toHaveBeenCalled();
    expect(createObjectURL).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock');
  });

  it('disables the export button and shows "Preparing your export…" until the file is ready', async () => {
    let resolveExport;
    exportNotes.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveExport = resolve;
        }),
    );
    global.URL.createObjectURL = jest.fn(() => 'blob:mock');
    global.URL.revokeObjectURL = jest.fn();
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Alpha');

    await user.click(screen.getByRole('button', { name: 'Export' }));

    const busy = screen.getByRole('button', { name: 'Preparing your export…' });
    expect(busy).toBeDisabled();
    expect(exportNotes).toHaveBeenCalledTimes(1);
    // A second click while the export is being prepared must not start another request.
    await user.click(busy);
    expect(exportNotes).toHaveBeenCalledTimes(1);

    resolveExport({ blob: new Blob(['{}']), filename: 'notes-export.json' });

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Export' })).toBeEnabled(),
    );
    expect(screen.queryByRole('button', { name: 'Preparing your export…' })).not.toBeInTheDocument();
  });

  it('imports a file and reloads the list', async () => {
    importNotes.mockResolvedValue({ imported: 2, skipped: 1, errors: [] });
    const user = userEvent.setup();
    const file = new File(['{"notes":[]}'], 'notes.json', { type: 'application/json' });

    renderDashboard();
    await screen.findByText('Alpha');
    await user.upload(screen.getByLabelText('Import notes file'), file);

    await waitFor(() => expect(importNotes).toHaveBeenCalledWith(file));
    await waitFor(() => expect(listNotes).toHaveBeenCalledTimes(2));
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
