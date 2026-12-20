import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { getNote, listNotes } from '../api/notes.js';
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
  restoreNote: jest.fn(),
  permanentlyDeleteNote: jest.fn(),
  getNoteCounts: jest.fn().mockResolvedValue({
    all: 0,
    recent: 0,
    pinned: 0,
    favorites: 0,
    archive: 0,
    trash: 0,
  }),
  listNoteAttachments: jest.fn().mockResolvedValue([]),
  uploadNoteFile: jest.fn(),
  deleteNoteAttachment: jest.fn(),
}));
jest.mock('../api/categories.js', () => ({
  listCategories: jest.fn().mockResolvedValue([]),
  createCategory: jest.fn(),
  renameCategory: jest.fn(),
  deleteCategory: jest.fn(),
}));
jest.mock('../api/tags.js', () => ({
  listTags: jest.fn(),
  attachTagToNote: jest.fn(),
  detachTagFromNote: jest.fn(),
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
    listNotes.mockResolvedValue({ notes: [], total: 0, hasMore: false, pagination: {} });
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

    const sidebar = await screen.findByRole('complementary', { name: 'Notes navigation' });
    expect(await screen.findByText('work')).toBeInTheDocument();
    expect(sidebar).toHaveTextContent('work4');
    expect(sidebar).toHaveTextContent('ideas0');
  });

  it('adds a tag when a comma is typed, trimming whitespace', async () => {
    const user = userEvent.setup();
    getNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>Body</p>', tags: [] });
    attachTagToNote.mockResolvedValue({ tags: [{ id: 9, name: 'long' }] });

    renderEditor();
    const input = await screen.findByLabelText('Tags');
    expect(input).toHaveAttribute('maxLength', '50');

    await user.type(input, '  long,');

    await waitFor(() => expect(attachTagToNote).toHaveBeenCalledWith(7, { name: 'long' }));
    expect(await screen.findByText('long')).toBeInTheDocument();
    expect(input).toHaveValue('');
  });

  it('caps a tag name at 50 characters', async () => {
    getNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>Body</p>', tags: [] });
    attachTagToNote.mockResolvedValue({ tags: [] });

    renderEditor();
    const input = await screen.findByLabelText('Tags');

    fireEvent.change(input, { target: { value: 'x'.repeat(60) } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() =>
      expect(attachTagToNote).toHaveBeenCalledWith(7, { name: 'x'.repeat(50) }),
    );
  });

  it('rejects a duplicate tag with "Tag already added" and calls no API', async () => {
    const user = userEvent.setup();
    getNote.mockResolvedValue({
      id: 7,
      title: 'Existing',
      content: '<p>Body</p>',
      tags: [{ id: 1, name: 'work' }],
    });
    listTags.mockResolvedValue({ tags: [{ id: 1, name: 'work', noteCount: 1 }] });

    renderEditor();
    const input = await screen.findByLabelText('Tags');

    await user.type(input, ' Work {Enter}');

    expect(await screen.findByText('Tag already added')).toBeInTheDocument();
    expect(attachTagToNote).not.toHaveBeenCalled();
  });

  it('opens the left navigation with main, organization and storage sections', async () => {
    const user = userEvent.setup();
    listTags.mockResolvedValue({
      tags: [
        { id: 1, name: 'work', noteCount: 4 },
        { id: 2, name: 'ideas', noteCount: 0 },
      ],
    });

    renderDashboard();

    const menuButton = await screen.findByRole('button', { name: 'Open menu' });
    expect(menuButton).toHaveAttribute('aria-expanded', 'false');
    expect(menuButton).toHaveAttribute('aria-controls', 'notes-navigation');

    await user.click(menuButton);

    expect(menuButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Close navigation' })).toBeInTheDocument();
    expect(screen.getByText('Main')).toBeInTheDocument();
    expect(screen.getByText('Organization')).toBeInTheDocument();
    expect(screen.getByText('Storage')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /work/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ideas/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Manage tags' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Manage categories' })).toBeInTheDocument();
  });

  it('filters the notes list when a sidebar tag is clicked and clears on a second click', async () => {
    const user = userEvent.setup();
    listTags.mockResolvedValue({ tags: [{ id: 1, name: 'work', noteCount: 4 }] });

    renderDashboard();
    const tagButton = await screen.findByRole('button', { name: /work/ });
    expect(tagButton).toHaveAttribute('aria-pressed', 'false');

    await user.click(tagButton);

    await waitFor(() =>
      expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', tag: 1, page: 1 }),
    );
    expect(tagButton).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByText('No notes tagged "work".')).toBeInTheDocument();

    await user.click(tagButton);

    await waitFor(() => expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', page: 1 }));
    expect(tagButton).toHaveAttribute('aria-pressed', 'false');
  });
});
