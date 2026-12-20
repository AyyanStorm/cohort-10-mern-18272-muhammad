import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { listCategories } from '../api/categories.js';
import {
  deleteNote,
  getNoteCounts,
  listNotes,
  permanentlyDeleteNote,
  restoreNote,
  updateNote,
} from '../api/notes.js';
import { listTags } from '../api/tags.js';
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
  updateNote: jest.fn(),
  restoreNote: jest.fn(),
  permanentlyDeleteNote: jest.fn(),
  getNoteCounts: jest.fn(),
}));
jest.mock('../api/categories.js', () => ({
  listCategories: jest.fn(),
  createCategory: jest.fn(),
  renameCategory: jest.fn(),
  deleteCategory: jest.fn(),
}));
jest.mock('../api/tags.js', () => ({
  listTags: jest.fn(),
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

const COUNTS = { all: 2, recent: 2, pinned: 1, favorites: 1, archive: 1, trash: 1 };
const NOTE = {
  id: 1,
  title: 'Alpha plan',
  content: '<p>First paragraph</p>',
  updated_at: '2026-01-05T10:00:00.000Z',
  created_at: '2026-01-02T10:00:00.000Z',
  pinned: false,
  favorite: false,
  archived_at: null,
  deleted_at: null,
};

function renderDashboard() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/notes/new" element={<div>Editor page</div>} />
          <Route path="/profile" element={<div>Profile page</div>} />
          <Route path="/login" element={<div>Login page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function openNav(user) {
  await user.click(await screen.findByRole('button', { name: 'Open menu' }));
  return screen.getByRole('complementary', { name: 'Notes navigation' });
}

describe('MemoSpace workspace', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
    listNotes.mockResolvedValue({ notes: [NOTE], pagination: {} });
    getNoteCounts.mockResolvedValue(COUNTS);
    listCategories.mockResolvedValue([]);
    listTags.mockResolvedValue({ tags: [] });
    updateNote.mockImplementation(async (id, patch) => ({ ...NOTE, pinned: true, id, ...patch }));
    deleteNote.mockResolvedValue(undefined);
    restoreNote.mockImplementation(async () => ({ ...NOTE, deleted_at: null }));
    permanentlyDeleteNote.mockResolvedValue(undefined);
  });

  it('sorts through the unified toolbar dropdown', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.click(screen.getByRole('button', { name: /Sort notes/ }));
    expect(screen.getByRole('option', { name: 'Recently updated' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Recently created' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Oldest first' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Title A–Z' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Title Z–A' })).toBeInTheDocument();

    await user.click(screen.getByRole('option', { name: 'Title A–Z' }));
    await waitFor(() => expect(listNotes).toHaveBeenLastCalledWith({ sort: 'title', page: 1 }));
    expect(screen.getByRole('button', { name: 'Sort notes (Title A–Z)' })).toBeInTheDocument();
  });

  it('stages filters in the panel, applies them together and clears them all', async () => {
    listCategories.mockResolvedValue([{ id: 5, name: 'Work', noteCount: 2 }]);
    listTags.mockResolvedValue({ tags: [{ id: 7, name: 'urgent', noteCount: 1 }] });
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.click(screen.getByRole('button', { name: 'Filter notes' }));
    const panel = screen.getByRole('dialog', { name: 'Filters' });
    await user.selectOptions(within(panel).getByLabelText('Status'), 'pinned');
    await user.selectOptions(within(panel).getByLabelText('Category'), '5');
    await user.click(within(panel).getByRole('checkbox', { name: 'urgent' }));
    fireEvent.change(within(panel).getByLabelText('From'), { target: { value: '2026-01-01' } });

    // Nothing has been requested until Apply Filters is pressed.
    expect(listNotes).toHaveBeenCalledTimes(1);

    await user.click(within(panel).getByRole('button', { name: 'Apply Filters' }));
    await waitFor(() =>
      expect(listNotes).toHaveBeenLastCalledWith({
        sort: 'updated',
        view: 'pinned',
        category: 5,
        tag: 7,
        from: '2026-01-01',
        page: 1,
      }),
    );
    expect(screen.getByText('4', { selector: '.toolbar-control__badge' })).toBeInTheDocument();
    expect(screen.getByText('Pinned')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Filter notes' }));
    await user.click(
      within(screen.getByRole('dialog', { name: 'Filters' })).getByRole('button', {
        name: 'Clear All Filters',
      }),
    );
    await waitFor(() => expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', page: 1 }));
    expect(screen.queryByText('4', { selector: '.toolbar-control__badge' })).not.toBeInTheDocument();
  });

  it('navigates between workspace sections and stores', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Alpha plan');

    let nav = await openNav(user);
    await user.click(within(nav).getByRole('button', { name: /Pinned/ }));
    await waitFor(() =>
      expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', view: 'pinned', page: 1 }),
    );

    nav = await openNav(user);
    await user.click(within(nav).getByRole('button', { name: /Favorites/ }));
    await waitFor(() =>
      expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', view: 'favorites', page: 1 }),
    );

    nav = await openNav(user);
    await user.click(within(nav).getByRole('button', { name: /^Archive/ }));
    await waitFor(() =>
      expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', view: 'archive', page: 1 }),
    );

    nav = await openNav(user);
    await user.click(within(nav).getByRole('button', { name: /Trash/ }));
    await waitFor(() =>
      expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', view: 'trash', page: 1 }),
    );
  });

  it('pins, favorites and archives notes from the three-dot menu', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.click(screen.getByRole('button', { name: 'Actions for Alpha plan' }));
    await user.click(screen.getByRole('menuitem', { name: 'Pin' }));
    await waitFor(() => expect(updateNote).toHaveBeenCalledWith(1, { pinned: true }));
    await waitFor(() => expect(document.querySelector('.note-card--pinned')).toBeInTheDocument());

    await user.click(screen.getByRole('button', { name: 'Actions for Alpha plan' }));
    expect(screen.getByRole('menuitem', { name: 'Unpin' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Add to Favorites' }));
    await waitFor(() => expect(updateNote).toHaveBeenCalledWith(1, { favorite: true }));

    await user.click(screen.getByRole('button', { name: 'Actions for Alpha plan' }));
    await user.click(screen.getByRole('menuitem', { name: 'Archive' }));
    await waitFor(() => expect(updateNote).toHaveBeenCalledWith(1, { archived: true }));
    await waitFor(() => expect(screen.queryByText('Alpha plan')).not.toBeInTheDocument());
  });

  it('moves notes to Trash without a confirm dialog', async () => {
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.click(screen.getByRole('button', { name: 'Actions for Alpha plan' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    await waitFor(() => expect(deleteNote).toHaveBeenCalledWith(1));
    expect(await screen.findByText('Your notebook is empty.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('restores a trashed note from the Trash section', async () => {
    const trashed = { ...NOTE, deleted_at: '2026-01-06T10:00:00.000Z' };
    listNotes.mockResolvedValue({ notes: [trashed], pagination: {} });
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Alpha plan');

    const nav = await openNav(user);
    await user.click(within(nav).getByRole('button', { name: /Trash/ }));
    await waitFor(() =>
      expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', view: 'trash', page: 1 }),
    );

    await user.click(await screen.findByRole('button', { name: 'Actions for Alpha plan' }));
    expect(screen.queryByRole('menuitem', { name: 'Open / Edit' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Restore' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete permanently' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Restore' }));
    await waitFor(() => expect(restoreNote).toHaveBeenCalledWith(1));
    await waitFor(() => expect(screen.queryByText('Alpha plan')).not.toBeInTheDocument());
  });

  it('permanently deletes a trashed note after confirmation', async () => {
    const trashed = { ...NOTE, deleted_at: '2026-01-06T10:00:00.000Z' };
    listNotes.mockResolvedValue({ notes: [trashed], pagination: {} });
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Alpha plan');

    const nav = await openNav(user);
    await user.click(within(nav).getByRole('button', { name: /Trash/ }));
    await waitFor(() =>
      expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', view: 'trash', page: 1 }),
    );

    await user.click(await screen.findByRole('button', { name: 'Actions for Alpha plan' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete permanently' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Delete permanently' }));
    await waitFor(() => expect(permanentlyDeleteNote).toHaveBeenCalledWith(1));
  });

  it('opens search with "/" and shortcuts help with "?"', async () => {
    listNotes.mockResolvedValue({ notes: [], pagination: {} });
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Your notebook is empty.');

    await user.keyboard('/');
    expect(screen.getByLabelText('Search notes')).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.getByRole('button', { name: 'Search notes' })).toHaveFocus();
    await user.keyboard('?');
    const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' });
    expect(within(dialog).getByText('Create a new note')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).not.toBeInTheDocument(),
    );
  });

  it('navigates to a new note with "N"', async () => {
    listNotes.mockResolvedValue({ notes: [], pagination: {} });
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Your notebook is empty.');

    await user.keyboard('n');
    expect(await screen.findByText('Editor page')).toBeInTheDocument();
  });
});
