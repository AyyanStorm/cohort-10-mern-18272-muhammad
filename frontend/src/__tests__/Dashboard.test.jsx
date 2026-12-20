import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { deleteNote, listNotes } from '../api/notes.js';
import { logoutRequest } from '../api/auth.js';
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
  getNoteCounts: jest.fn().mockResolvedValue({
    all: 0,
    recent: 0,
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

const NOTE = {
  id: 1,
  title: 'Alpha plan',
  content: '<p>First paragraph</p><p>Second</p>',
  updated_at: '2026-01-05T10:00:00.000Z',
};

async function openSearch(user) {
  await user.click(screen.getByRole('button', { name: 'Search notes' }));
  return screen.getByLabelText('Search notes');
}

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

  it('shows skeleton rows while the first page is loading, then the notes', async () => {
    let resolveList;
    listNotes.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveList = resolve;
        }),
    );

    renderDashboard();

    const skeleton = screen.getByTestId('notes-skeleton');
    expect(skeleton).toBeInTheDocument();
    expect(screen.getByText('Loading notes…')).toBeInTheDocument();
    expect(skeleton.querySelectorAll('.skeleton--title').length).toBeGreaterThanOrEqual(3);
    expect(screen.queryByText('Alpha plan')).not.toBeInTheDocument();

    resolveList({
      notes: [NOTE],
      pagination: { page: 1, limit: 20, total: 1, pages: 1 },
    });

    expect(await screen.findByText('Alpha plan')).toBeInTheDocument();
    expect(screen.queryByTestId('notes-skeleton')).not.toBeInTheDocument();
  });

  it('shows the empty state when there are no notes', async () => {
    listNotes.mockResolvedValue({ notes: [], pagination: {} });

    renderDashboard();

    expect(await screen.findByText('Your notebook is empty.')).toBeInTheDocument();
  });

  it('shows a plain message instead of the raw server error when the list request fails', async () => {
    listNotes.mockRejectedValue({
      response: { data: { error: { message: 'ER_PARSE_ERROR: syntax at "+++"' } } },
    });

    renderDashboard();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not load your notes');
    expect(alert).not.toHaveTextContent('ER_PARSE_ERROR');
  });

  it('moves a note to Trash from the action menu', async () => {
    listNotes.mockResolvedValue({ notes: [NOTE], pagination: {} });
    deleteNote.mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.click(screen.getByRole('button', { name: 'Actions for Alpha plan' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));

    expect(deleteNote).toHaveBeenCalledWith(1);
    await screen.findByText('Your notebook is empty.');
  });

  it('keeps the note when moving it to Trash fails', async () => {
    listNotes.mockResolvedValue({ notes: [NOTE], pagination: {} });
    deleteNote.mockRejectedValue({ response: { data: { error: { message: 'Delete failed' } } } });
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.click(screen.getByRole('button', { name: 'Actions for Alpha plan' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));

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

  it('opens the profile page from the profile icon menu', async () => {
    listNotes.mockResolvedValue({ notes: [], pagination: {} });
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Your notebook is empty.');

    expect(screen.queryByRole('button', { name: 'Profile' })).not.toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: 'Open profile menu' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);
    expect(screen.getByRole('menu', { name: 'Profile menu' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: /Profile/ }));

    expect(await screen.findByText('Profile page')).toBeInTheDocument();
  });

  it('confirms log out once from the profile menu before signing out', async () => {
    listNotes.mockResolvedValue({ notes: [], pagination: {} });
    logoutRequest.mockResolvedValue(undefined);
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Your notebook is empty.');

    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open profile menu' }));
    await user.click(screen.getByRole('menuitem', { name: /Log out/ }));

    expect(await screen.findByRole('dialog', { name: 'Log out of MemoSpace?' })).toBeInTheDocument();
    expect(logoutRequest).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Stay signed in' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(logoutRequest).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Open profile menu' })).toHaveFocus();

    await user.click(screen.getByRole('button', { name: 'Open profile menu' }));
    await user.click(screen.getByRole('menuitem', { name: /Log out/ }));
    await user.click(screen.getByRole('button', { name: 'Log out' }));

    await waitFor(() => expect(logoutRequest).toHaveBeenCalledTimes(1));
    expect(await screen.findByText('Login page')).toBeInTheDocument();
  });

  it('closes the profile menu with Escape and keeps focus on the trigger', async () => {
    listNotes.mockResolvedValue({ notes: [], pagination: {} });
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Your notebook is empty.');

    const trigger = screen.getByRole('button', { name: 'Open profile menu' });
    await user.click(trigger);
    expect(screen.getByRole('menu', { name: 'Profile menu' })).toBeInTheDocument();

    await user.keyboard('{Escape}');

    expect(screen.queryByRole('menu', { name: 'Profile menu' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open profile menu' })).toHaveFocus();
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

    await user.click(screen.getByRole('button', { name: 'Load more' }));

    expect(await screen.findByText('Beta follow-up')).toBeInTheDocument();
    expect(screen.getByText('Alpha plan')).toBeInTheDocument();
    expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', page: 2 });
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
  });

  it('disables the Load more button and labels it Loading… while the next page is fetching', async () => {
    let resolveSecondPage;
    listNotes
      .mockResolvedValueOnce({
        notes: [NOTE],
        hasMore: true,
        pagination: { page: 1, limit: 20, total: 2, pages: 2, hasMore: true },
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecondPage = resolve;
          }),
      );
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.click(screen.getByRole('button', { name: 'Load more' }));

    const busy = await screen.findByRole('button', { name: 'Loading…' });
    expect(busy).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();

    resolveSecondPage({
      notes: [{ ...NOTE, id: 2, title: 'Beta follow-up' }],
      hasMore: false,
      pagination: { page: 2, limit: 20, total: 2, pages: 2, hasMore: false },
    });

    expect(await screen.findByText('Beta follow-up')).toBeInTheDocument();
    // Last page: the control disappears instead of sitting there disabled.
    expect(screen.queryByRole('button', { name: 'Loading…' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(document.querySelector('.load-more')).toBeNull();
  });

  it('renders no Load more control when the first page already holds every note', async () => {
    listNotes.mockResolvedValue({
      notes: [NOTE],
      hasMore: false,
      pagination: { page: 1, limit: 20, total: 1, pages: 1, hasMore: false },
    });

    renderDashboard();
    await screen.findByText('Alpha plan');

    expect(screen.queryByRole('button', { name: /load more/i })).not.toBeInTheDocument();
    expect(document.querySelector('.load-more')).toBeNull();
  });

  it('expands the search field from the header icon and collapses on Escape', async () => {
    listNotes.mockResolvedValue({ notes: [], pagination: {} });
    const user = userEvent.setup();
    const { container } = renderDashboard();

    await screen.findByText('Your notebook is empty.');
    expect(container.querySelector('.header-search')).not.toHaveClass('header-search--open');

    const trigger = screen.getByRole('button', { name: 'Search notes' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);

    const input = screen.getByLabelText('Search notes');
    expect(input).toHaveAttribute('placeholder', 'Search notes, tags, categories…');
    expect(input).toHaveFocus();
    expect(container.querySelector('.header-search')).toHaveClass('header-search--open');
    expect(container.querySelector('.header-actions')).toHaveClass('header-actions--searching');
    expect(screen.getByRole('button', { name: 'Close search' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );

    await user.type(input, 'roadmap');
    expect(input).toHaveValue('roadmap');

    await user.keyboard('{Escape}');

    expect(container.querySelector('.header-search')).not.toHaveClass('header-search--open');
    expect(container.querySelector('#notes-search')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Search notes' })).toHaveFocus();
  });

  it('resets to page 1 when the search changes after loading more', async () => {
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
      })
      .mockResolvedValueOnce({
        notes: [{ ...NOTE, id: 3, title: 'Alpha result' }],
        hasMore: false,
        pagination: { page: 1, limit: 20, total: 1, pages: 1, hasMore: false },
      });
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.click(screen.getByRole('button', { name: 'Load more' }));
    await screen.findByText('Beta follow-up');
    expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', page: 2 });

    await user.type(await openSearch(user), 'alpha');

    await waitFor(
      () => expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', search: 'alpha', page: 1 }),
      { timeout: 2000 },
    );
    expect(await screen.findByRole('heading', { name: 'Alpha result' })).toBeInTheDocument();
    expect(screen.queryByText('Beta follow-up')).not.toBeInTheDocument();
  });

  it('shows No notes match "<term>" when a search returns nothing', async () => {
    listNotes
      .mockResolvedValueOnce({
        notes: [NOTE],
        hasMore: false,
        pagination: { page: 1, limit: 20, total: 1, pages: 1, hasMore: false },
      })
      .mockResolvedValueOnce({
        notes: [],
        hasMore: false,
        pagination: { page: 1, limit: 20, total: 0, pages: 1, hasMore: false },
      });
    const user = userEvent.setup();

    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.type(await openSearch(user), 'quantum');

    expect(
      await screen.findByText('No notes match "quantum"', {}, { timeout: 2500 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the empty-search message and no error for symbol-only input', async () => {
    listNotes
      .mockResolvedValueOnce({
        notes: [NOTE],
        hasMore: false,
        pagination: { page: 1, limit: 20, total: 1, pages: 1, hasMore: false },
      })
      .mockResolvedValueOnce({
        notes: [],
        hasMore: false,
        pagination: { page: 1, limit: 20, total: 0, pages: 1, hasMore: false },
      });
    const user = userEvent.setup();
    const term = '+ - @ ( ) < > ~ * "';

    renderDashboard();
    await screen.findByText('Alpha plan');

    await user.type(await openSearch(user), term);

    expect(
      await screen.findByText(`No notes match "${term}"`, {}, { timeout: 2500 }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(listNotes).toHaveBeenLastCalledWith({ sort: 'updated', search: term, page: 1 });
  });
});
