import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { getNote } from '../api/notes.js';
import { attachTagToNote, detachTagFromNote, listTags } from '../api/tags.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import Dashboard from '../pages/Dashboard.jsx';
import NoteEditor from '../pages/NoteEditor.jsx';

jest.mock('../api/auth.js', () => ({
  loginRequest: jest.fn(),
  signupRequest: jest.fn(),
  logoutRequest: jest.fn(),
}));
jest.mock('../api/users.js', () => ({ fetchMe: jest.fn() }));
jest.mock('../api/notes.js', () => ({
  listNotes: jest.fn().mockResolvedValue({ notes: [], total: 0, hasMore: false, pagination: {} }),
  deleteNote: jest.fn(),
  getNote: jest.fn(),
  updateNote: jest.fn(),
  createNote: jest.fn(),
  exportNotes: jest.fn(),
  importNotes: jest.fn(),
}));
jest.mock('../api/tags.js', () => ({
  listTags: jest.fn(),
  attachTagToNote: jest.fn(),
  detachTagFromNote: jest.fn(),
}));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));
jest.mock('../components/RichTextEditor.jsx', () => ({
  __esModule: true,
  default: () => <textarea aria-label="Note content" />,
}));
jest.mock('../context/SocketContext.jsx', () => ({
  SocketProvider: ({ children }) => children,
  useSocket: () => ({ socket: null }),
}));

function renderEditor() {
  return render(
    <MemoryRouter initialEntries={['/notes/7']}>
      <Routes>
        <Route path="/notes/:id" element={<NoteEditor />} />
        <Route path="/" element={<div>Dashboard page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider>
        <Dashboard />
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('tags UI', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listTags.mockResolvedValue({ tags: [] });
  });

  it('shows the note’s tags as chips and removes one', async () => {
    const user = userEvent.setup();
    getNote.mockResolvedValue({
      id: 7,
      title: 'Existing',
      content: '<p>Body</p>',
      tags: [
        { id: 1, name: 'work' },
        { id: 2, name: 'ideas' },
      ],
    });
    detachTagFromNote.mockResolvedValue({ tags: [{ id: 2, name: 'ideas' }] });

    renderEditor();

    expect(await screen.findByText('work')).toBeInTheDocument();
    expect(screen.getByText('ideas')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove tag work' }));

    await waitFor(() => expect(detachTagFromNote).toHaveBeenCalledWith(7, 1));
    await waitFor(() => expect(screen.queryByText('work')).not.toBeInTheDocument());
    expect(screen.getByText('ideas')).toBeInTheDocument();
  });

  it('attaches an existing tag from the autocomplete and a new one by name', async () => {
    const user = userEvent.setup();
    getNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>Body</p>', tags: [] });
    listTags
      .mockResolvedValueOnce({ tags: [{ id: 5, name: 'reading', noteCount: 3 }] })
      .mockResolvedValue({ tags: [{ id: 5, name: 'reading' }, { id: 6, name: 'fresh', noteCount: 0 }] });
    attachTagToNote
      .mockResolvedValueOnce({ tags: [{ id: 5, name: 'reading' }] })
      .mockResolvedValueOnce({
        tags: [
          { id: 5, name: 'reading' },
          { id: 6, name: 'fresh' },
        ],
      });

    renderEditor();
    const input = await screen.findByLabelText('Tags');

    // Existing tag: the id is sent, not the text, so no duplicate is created.
    await user.type(input, 'Reading{Enter}');
    await waitFor(() => expect(attachTagToNote).toHaveBeenCalledWith(7, { tagId: 5 }));

    // New tag: sent by name so the backend creates it.
    await user.type(input, 'fresh{Enter}');
    await waitFor(() => expect(attachTagToNote).toHaveBeenCalledWith(7, { name: 'fresh' }));

    expect(await screen.findByText('reading')).toBeInTheDocument();
    expect(await screen.findByText('fresh')).toBeInTheDocument();
    expect(input).toHaveValue('');
  });

  it('lists tags with counts in the dashboard sidebar', async () => {
    listTags.mockResolvedValue({
      tags: [
        { id: 1, name: 'work', noteCount: 4 },
        { id: 2, name: 'ideas', noteCount: 0 },
      ],
    });

    renderDashboard();

    const sidebar = await screen.findByRole('complementary', { name: 'Tags' });
    expect(await screen.findByText('work')).toBeInTheDocument();
    expect(sidebar).toHaveTextContent('work4');
    expect(sidebar).toHaveTextContent('ideas0');
  });
});
