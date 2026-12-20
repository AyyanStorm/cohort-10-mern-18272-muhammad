import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { listCategories } from '../api/categories.js';
import { listNotes } from '../api/notes.js';
import {
  createSavedSearch,
  deleteSavedSearch,
  getSearchSuggestions,
  listSavedSearches,
  recordSearchHistory,
} from '../api/searches.js';
import { listTags } from '../api/tags.js';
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
jest.mock('../api/inbox.js', () => ({
  getInboxCounts: jest.fn().mockResolvedValue({ pending: 0 }),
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
jest.mock('../api/searches.js', () => ({
  listSavedSearches: jest.fn(),
  createSavedSearch: jest.fn(),
  deleteSavedSearch: jest.fn(),
  listSearchHistory: jest.fn().mockResolvedValue([]),
  recordSearchHistory: jest.fn(),
  clearSearchHistory: jest.fn().mockResolvedValue(undefined),
  getSearchSuggestions: jest.fn(),
}));

const NOTE = {
  id: 1,
  title: 'Quarterly roadmap',
  content: '<p>notes</p>',
  updated_at: '2026-12-10T10:00:00Z',
  created_at: '2026-12-01T10:00:00Z',
  pinned: false,
  favorite: false,
  archived_at: null,
  deleted_at: null,
};

const SAVED = {
  id: 11,
  name: 'Work urgent',
  query: 'tag:work',
  filters: {
    status: 'pinned',
    sort: 'title',
    categoryId: null,
    tagId: null,
    tagIds: [2, 3],
    tagMatch: 'all',
    from: '',
    to: '',
    updatedFrom: '2026-12-01',
    updatedTo: '2026-12-31',
  },
};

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

async function openSearch(user) {
  await user.click(screen.getByRole('button', { name: 'Search notes' }));
  return screen.getByLabelText('Search notes');
}

describe('advanced search and saved searches UI', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
    listNotes.mockResolvedValue({ notes: [NOTE], pagination: {} });
    listCategories.mockResolvedValue([]);
    listTags.mockResolvedValue({ tags: [] });
    listSavedSearches.mockResolvedValue([]);
    createSavedSearch.mockResolvedValue({ ...SAVED, id: 12, name: 'Quarterly', query: 'quarterly' });
    deleteSavedSearch.mockResolvedValue(undefined);
    recordSearchHistory.mockResolvedValue({ id: 1, query: 'quarterly' });
    getSearchSuggestions.mockResolvedValue([]);
  });

  it('lists, applies and deletes saved searches from the filter panel', async () => {
    listSavedSearches.mockResolvedValue([SAVED]);
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Quarterly roadmap');

    await user.click(screen.getByRole('button', { name: 'Filter notes' }));
    const panel = screen.getByRole('dialog', { name: 'Filters' });
    expect(within(panel).getByText('Work urgent')).toBeInTheDocument();

    await user.click(within(panel).getByRole('button', { name: /^Work urgent/ }));
    await waitFor(() =>
      expect(listNotes).toHaveBeenLastCalledWith({
        sort: 'title',
        view: 'pinned',
        search: 'tag:work',
        tagIds: '2,3',
        tagMatch: 'all',
        updatedFrom: '2026-12-01',
        updatedTo: '2026-12-31',
        page: 1,
      }),
    );
    expect(screen.getByLabelText('Search notes')).toHaveValue('tag:work');

    await user.click(screen.getByRole('button', { name: 'Filter notes' }));
    const reopened = screen.getByRole('dialog', { name: 'Filters' });
    await user.click(
      within(reopened).getByRole('button', { name: 'Delete saved search Work urgent' }),
    );
    await waitFor(() => expect(deleteSavedSearch).toHaveBeenCalledWith(11));
    expect(within(reopened).queryByText('Work urgent')).not.toBeInTheDocument();
  });

  it('saves the current query and filter snapshot under a name', async () => {
    listTags.mockResolvedValue({ tags: [{ id: 7, name: 'urgent' }] });
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Quarterly roadmap');

    const input = await openSearch(user);
    await user.type(input, 'quarterly');
    await user.click(screen.getByRole('button', { name: 'Filter notes' }));
    const panel = screen.getByRole('dialog', { name: 'Filters' });
    await user.click(within(panel).getByRole('checkbox', { name: 'urgent' }));
    fireEvent.change(within(panel).getByLabelText('Edited from'), {
      target: { value: '2026-12-01' },
    });
    await user.type(within(panel).getByLabelText('Saved search name'), 'Quarterly urgent');
    await user.click(within(panel).getByRole('button', { name: 'Apply Filters' }));
    await user.click(screen.getByRole('button', { name: 'Filter notes' }));
    const savePanel = screen.getByRole('dialog', { name: 'Filters' });
    const nameInput = within(savePanel).getByLabelText('Saved search name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Quarterly urgent');
    await user.click(within(savePanel).getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(createSavedSearch).toHaveBeenCalledWith({
        name: 'Quarterly urgent',
        query: 'quarterly',
        filters: expect.objectContaining({
          status: 'all',
          sort: 'updated',
          tagId: 7,
          tagIds: [],
          updatedFrom: '2026-12-01',
        }),
      }),
    );
    await waitFor(() => expect(within(savePanel).getByText('Quarterly')).toBeInTheDocument());
    expect(within(savePanel).getByLabelText('Saved search name')).toHaveValue('');
  });

  it('applies multiple tag and edited-date filters', async () => {
    listTags.mockResolvedValue({
      tags: [
        { id: 7, name: 'urgent' },
        { id: 8, name: 'work' },
      ],
    });
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Quarterly roadmap');

    await user.click(screen.getByRole('button', { name: 'Filter notes' }));
    const panel = screen.getByRole('dialog', { name: 'Filters' });
    await user.click(within(panel).getByRole('checkbox', { name: 'urgent' }));
    await user.click(within(panel).getByRole('checkbox', { name: 'work' }));
    await user.click(within(panel).getByRole('button', { name: 'All tags' }));
    fireEvent.change(within(panel).getByLabelText('Edited to'), {
      target: { value: '2026-12-31' },
    });
    await user.click(within(panel).getByRole('button', { name: 'Apply Filters' }));

    await waitFor(() =>
      expect(listNotes).toHaveBeenLastCalledWith({
        sort: 'updated',
        tagIds: '7,8',
        tagMatch: 'all',
        updatedTo: '2026-12-31',
        page: 1,
      }),
    );
    expect(screen.getByText(/2 tags · Edited date/)).toBeInTheDocument();
  });

  it('shows suggestions and inserts operator and tag values into the search field', async () => {
    getSearchSuggestions.mockResolvedValue([
      { type: 'tag', label: 'quarterly', value: 'tag:"quarterly"', subtitle: 'Tag' },
      { type: 'note', label: 'Quarterly roadmap', value: 'Quarterly roadmap', subtitle: 'Note' },
    ]);
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Quarterly roadmap');

    const input = await openSearch(user);
    await user.type(input, 'quarter');
    const assist = await screen.findByRole('listbox', { name: 'Search suggestions' });
    const operator = await within(assist).findByRole('button', { name: 'is:pinned' });
    await user.click(operator);
    expect(input).toHaveValue('quarter is:pinned');

    const tagOption = await within(
      screen.getByRole('listbox', { name: 'Search suggestions' }),
    ).findByRole('option', { name: /quarterly/ });
    await user.click(tagOption);
    expect(input).toHaveValue('quarter is:pinned tag:"quarterly"');
  });

  it('records settled searches in history and announces fuzzy fallbacks', async () => {
    listNotes.mockResolvedValue({ notes: [NOTE], fuzzy: true, pagination: {} });
    const user = userEvent.setup();
    renderDashboard();
    await screen.findByText('Quarterly roadmap');

    const input = await openSearch(user);
    await user.type(input, 'quartrly');
    await waitFor(
      () =>
        expect(recordSearchHistory).toHaveBeenCalledWith({
          query: 'quartrly',
          filters: expect.objectContaining({ status: 'all', sort: 'updated' }),
        }),
      { timeout: 2000 },
    );
    expect(await screen.findByText(/No exact matches/)).toBeInTheDocument();
    expect(screen.getByText('quartrly')).toBeInTheDocument();
  });
});
