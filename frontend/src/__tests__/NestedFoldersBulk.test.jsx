import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { bulkNotes, listNotes } from '../api/notes.js';
import { createCategory, renameCategory } from '../api/categories.js';
import ManageLibraryDialog from '../components/ManageLibraryDialog.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { SocketContext } from '../context/SocketContext.jsx';
import Dashboard from '../pages/Dashboard.jsx';

jest.mock('../api/auth.js', () => ({
  loginRequest: jest.fn(),
  signupRequest: jest.fn(),
  logoutRequest: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../api/users.js', () => ({ fetchMe: jest.fn() }));
jest.mock('../api/notes.js', () => ({
  listNotes: jest.fn(),
  bulkNotes: jest.fn(),
  deleteNote: jest.fn(),
  updateNote: jest.fn(),
  restoreNote: jest.fn(),
  permanentlyDeleteNote: jest.fn(),
  getNoteCounts: jest.fn().mockResolvedValue({
    all: 2,
    recent: 2,
    pinned: 0,
    favorites: 0,
    archive: 0,
    trash: 0,
  }),
}));
jest.mock('../api/categories.js', () => ({
  listCategories: jest.fn(),
  createCategory: jest.fn(),
  renameCategory: jest.fn(),
  deleteCategory: jest.fn().mockResolvedValue({ id: 1 }),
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

const NOTES = [
  { id: 11, title: 'Alpha', content: '<p>one</p>', updated_at: '2026-01-02T00:00:00Z' },
  { id: 12, title: 'Beta', content: '<p>two</p>', updated_at: '2026-01-01T00:00:00Z' },
];

const CATEGORIES = [
  { id: 1, name: 'Work', parentId: null, noteCount: 2 },
  { id: 2, name: 'Projects', parentId: 1, noteCount: 1 },
  { id: 3, name: 'Website', parentId: 2, noteCount: 0 },
];

function renderDashboard() {
  return render(
    <MemoryRouter>
      <AuthProvider>
        <SocketContext.Provider value={{ socket: null }}>
          <Dashboard />
        </SocketContext.Provider>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('nested folders and bulk note UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
    listNotes.mockResolvedValue({ notes: NOTES, pagination: {} });
    listCategoriesMock.mockResolvedValue(CATEGORIES);
    bulkNotes.mockResolvedValue({ updated: 2, ids: [11, 12] });
  });

  const { listCategories: listCategoriesMock } = jest.requireMock('../api/categories.js');

  it('renders nested folders, collapses a parent and shows clickable breadcrumbs', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Alpha');
    await screen.findByText('Projects');

    await user.click(screen.getByRole('button', { name: 'Collapse Work' }));
    expect(screen.queryByText('Projects')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Expand Work' }));
    expect(screen.getByText('Projects')).toBeInTheDocument();

    await user.click(screen.getByText('Projects').closest('button'));
    const breadcrumbs = await screen.findByRole('navigation', { name: 'Folder path' });
    expect(within(breadcrumbs).getByRole('button', { name: 'Projects' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(breadcrumbs).getByRole('button', { name: 'Work' })).toBeInTheDocument();

    await user.click(within(breadcrumbs).getByRole('button', { name: 'Work' }));
    await waitFor(() => {
      expect(listNotes).toHaveBeenLastCalledWith(
        expect.objectContaining({ category: 1, page: 1 }),
      );
    });
  });

  it('selects notes, moves them in bulk and clears selection afterwards', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Alpha');

    await user.click(screen.getByRole('button', { name: 'Select notes' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Alpha' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Beta' }));
    expect(screen.getByText('2 selected')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Move to folder'), '2');
    await user.click(screen.getByRole('button', { name: 'Move' }));

    await waitFor(() => {
      expect(bulkNotes).toHaveBeenCalledWith({
        ids: expect.arrayContaining([11, 12]),
        action: 'move',
        folderId: 2,
      });
    });
    expect(screen.queryByRole('region', { name: 'Bulk actions' })).not.toBeInTheDocument();
  });

  it('confirms before moving selected notes to Trash', async () => {
    const user = userEvent.setup();
    bulkNotes.mockResolvedValue({ updated: 2, ids: [11, 12] });
    renderDashboard();
    await screen.findByText('Alpha');

    await user.click(screen.getByRole('button', { name: 'Select notes' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select all loaded notes' }));
    await user.click(screen.getByRole('button', { name: 'Move to trash' }));
    expect(await screen.findByText('Move selected notes to Trash?')).toBeInTheDocument();
    expect(bulkNotes).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Move to Trash' }));
    await waitFor(() => {
      expect(bulkNotes).toHaveBeenCalledWith(
        expect.objectContaining({ ids: expect.arrayContaining([11, 12]), action: 'trash' }),
      );
    });
  });

  it('creates a nested category from the library manager with a parent', async () => {
    const user = userEvent.setup();
    createCategory.mockResolvedValue({ id: 4, name: 'Child', parentId: 1 });
    const onChanged = jest.fn();
    render(
      <ManageLibraryDialog
        open
        kind="category"
        items={CATEGORIES}
        onClose={jest.fn()}
        onChanged={onChanged}
      />,
    );

    await user.type(screen.getByLabelText('New category name'), 'Child');
    await user.selectOptions(screen.getByLabelText('Parent category'), '1');
    await user.click(screen.getByRole('button', { name: 'Add category' }));

    await waitFor(() => {
      expect(createCategory).toHaveBeenCalledWith('Child', 1);
    });
    expect(onChanged).toHaveBeenCalled();
  });

  it('moves an existing category under another parent from the manager', async () => {
    const user = userEvent.setup();
    renameCategory.mockResolvedValue({ id: 2, name: 'Projects', parentId: null });
    render(
      <ManageLibraryDialog
        open
        kind="category"
        items={CATEGORIES}
        onClose={jest.fn()}
        onChanged={jest.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Rename Projects' }));
    await user.selectOptions(screen.getByLabelText('Move Projects to'), '');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(renameCategory).toHaveBeenCalledWith(2, 'Projects', null);
    });
  });
});
