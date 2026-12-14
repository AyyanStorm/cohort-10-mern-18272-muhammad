import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { deleteNote, listNotes } from '../api/notes.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import Dashboard from '../pages/Dashboard.jsx';

jest.mock('../api/auth.js', () => ({
  loginRequest: jest.fn(),
  signupRequest: jest.fn(),
  logoutRequest: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../api/users.js', () => ({ fetchMe: jest.fn() }));
jest.mock('../api/notes.js', () => ({
  listNotes: jest.fn(),
  deleteNote: jest.fn(),
}));
jest.mock('../api/tags.js', () => ({
  listTags: jest.fn().mockResolvedValue({ tags: [] }),
}));

const NOTE = {
  id: 1,
  title: 'Alpha plan',
  content: '<p>First paragraph</p><p>Second</p>',
  updated_at: '2026-01-05T10:00:00.000Z',
};

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/notes/new" element={<div>Editor page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('Dashboard', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
  });

  it('renders the notes returned by the API', async () => {
    listNotes.mockResolvedValue({
      notes: [NOTE],
      pagination: { page: 1, limit: 20, total: 1, pages: 1 },
    });

    renderDashboard();

    expect(await screen.findByText('Alpha plan')).toBeInTheDocument();
    expect(screen.getByText('First paragraph Second')).toBeInTheDocument();
    expect(screen.getByText('1 note')).toBeInTheDocument();
  });

  it('shows the empty state when there are no notes', async () => {
    listNotes.mockResolvedValue({ notes: [], pagination: {} });

    renderDashboard();

    expect(await screen.findByText('Your notebook is empty.')).toBeInTheDocument();
  });

  it('shows an error when the list request fails', async () => {
    listNotes.mockRejectedValue({ response: { data: { error: { message: 'Session expired' } } } });

    renderDashboard();

    expect(await screen.findByRole('alert')).toHaveTextContent('Session expired');
  });

  it('deletes a note after confirmation', async () => {
    listNotes.mockResolvedValue({ notes: [NOTE], pagination: {} });
    deleteNote.mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.click(screen.getByRole('button', { name: 'Delete Alpha plan' }));
    expect(screen.getByRole('dialog', { name: 'Delete this note?' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(deleteNote).toHaveBeenCalledWith(1);
    await screen.findByText('Your notebook is empty.');
  });

  it('keeps the note when deletion fails', async () => {
    listNotes.mockResolvedValue({ notes: [NOTE], pagination: {} });
    deleteNote.mockRejectedValue({ response: { data: { error: { message: 'Delete failed' } } } });
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.click(screen.getByRole('button', { name: 'Delete Alpha plan' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Alpha plan')).toBeInTheDocument();
  });

  it('navigates to the editor from the new note button', async () => {
    listNotes.mockResolvedValue({ notes: [], pagination: {} });
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Your notebook is empty.');

    await user.click(screen.getByRole('button', { name: 'New note' }));

    expect(await screen.findByText('Editor page')).toBeInTheDocument();
  });

  it('loads the next page from the Load more button', async () => {
    listNotes
      .mockResolvedValueOnce({
        notes: [NOTE],
        hasMore: true,
        pagination: { page: 1, limit: 20, total: 2, pages: 2, hasMore: true },
      })
      .mockResolvedValueOnce({
        notes: [{ ...NOTE, id: 2, title: 'Beta follow-up' }],
        hasMore: false,
        pagination: { page: 2, limit: 20, total: 2, pages: 2, hasMore: false },
      });
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.click(screen.getByRole('button', { name: 'Load more notes' }));

    expect(await screen.findByText('Beta follow-up')).toBeInTheDocument();
    expect(screen.getByText('Alpha plan')).toBeInTheDocument();
    expect(listNotes).toHaveBeenLastCalledWith({ sort: 'newest', page: 2 });
    expect(screen.queryByRole('button', { name: 'Load more notes' })).not.toBeInTheDocument();
  });
});
