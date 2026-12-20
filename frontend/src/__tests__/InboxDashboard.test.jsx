import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import {
  createInboxItem,
  deleteInboxItem,
  getInboxCounts,
  listInbox,
  organizeInboxItem,
  updateInboxItem,
  uploadInboxFile,
} from '../api/inbox.js';
import {
  createGoal,
  deleteGoal,
  listGoals,
  updateGoal,
} from '../api/goals.js';
import { getUpcomingEvents } from '../api/events.js';
import { getRecentNotes } from '../api/notes.js';
import { listTasks, updateTask } from '../api/tasks.js';
import DailyDashboard from '../components/DailyDashboard.jsx';
import Inbox from '../pages/Inbox.jsx';
import { todayDateString } from '../utils/tasks.js';

jest.mock('react-hot-toast', () => {
  const mockToast = jest.fn();
  mockToast.success = jest.fn();
  mockToast.error = jest.fn();
  return { __esModule: true, default: mockToast };
});

jest.mock('../components/NotificationBell.jsx', () => ({
  __esModule: true,
  default: () => null,
}));

jest.mock('../api/inbox.js', () => ({
  inboxFileUrl: (id) => `/api/inbox/${id}/file`,
  listInbox: jest.fn(),
  getInboxCounts: jest.fn(),
  createInboxItem: jest.fn(),
  uploadInboxFile: jest.fn(),
  updateInboxItem: jest.fn(),
  organizeInboxItem: jest.fn(),
  deleteInboxItem: jest.fn(),
}));

jest.mock('../api/goals.js', () => ({
  listGoals: jest.fn(),
  createGoal: jest.fn(),
  updateGoal: jest.fn(),
  deleteGoal: jest.fn(),
}));

jest.mock('../api/events.js', () => ({
  getUpcomingEvents: jest.fn(),
}));

jest.mock('../api/notes.js', () => ({
  getRecentNotes: jest.fn(),
}));

jest.mock('../api/tasks.js', () => ({
  listTasks: jest.fn(),
  updateTask: jest.fn(),
}));

const PENDING_NOTE = {
  id: 1,
  type: 'note',
  title: 'Meeting follow-up',
  content: 'Send the recap to the team.',
  url: null,
  status: 'pending',
  createdAt: '2026-12-20T10:00:00.000Z',
  hasFile: false,
};

const COUNTS = { pending: 1, organized: 0, total: 1, byType: { note: 1 } };

function mockInbox(overrides = {}) {
  listInbox.mockResolvedValue({ items: [PENDING_NOTE], pagination: { total: 1 }, ...overrides });
  getInboxCounts.mockResolvedValue(COUNTS);
}

function renderInbox() {
  return render(
    <MemoryRouter initialEntries={['/inbox']}>
      <Inbox />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockInbox();
  createInboxItem.mockResolvedValue({
    id: 2,
    type: 'note',
    title: 'Call notes',
    content: 'Follow up next week.',
    status: 'pending',
    createdAt: '2026-12-20T11:00:00.000Z',
    hasFile: false,
  });
  uploadInboxFile.mockResolvedValue({
    id: 8,
    type: 'file',
    title: 'Invoice',
    fileName: 'invoice.pdf',
    fileSize: 2048,
    status: 'pending',
    createdAt: '2026-12-20T11:10:00.000Z',
    hasFile: true,
  });
  updateInboxItem.mockImplementation(async (id, payload) => ({
    ...PENDING_NOTE,
    id,
    ...payload,
  }));
  markInboxOrganized();
  deleteInboxItem.mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

function markInboxOrganized() {
  organizeInboxItem.mockImplementation(async (id, payload) => ({
    item: {
      ...PENDING_NOTE,
      id,
      status: 'organized',
      organizedId: 42,
      organizedTarget: payload.target,
    },
    target: { type: payload.target, id: 42, title: 'Saved title' },
  }));
}

function useTaskMocks() {
  listTasks.mockImplementation(async (params = {}) => {
    if (params.view === 'today') {
      return { tasks: [{ id: 1, title: 'Ship dashboard', due_date: todayDateString(), priority: 'high' }] };
    }
    return {
      tasks: [{ id: 2, title: 'Late task', due_date: '2020-01-01', priority: 'urgent' }],
    };
  });
  getUpcomingEvents.mockResolvedValue({
    events: [
      {
        id: 5,
        title: 'Design sync',
        startAt: '2026-12-21T10:00:00.000Z',
        endAt: '2026-12-21T11:00:00.000Z',
        allDay: false,
        color: 'coral',
      },
    ],
  });
  getRecentNotes.mockResolvedValue([
    { id: 9, title: 'Release notes', folder: 'Work', updated_at: '2026-12-20T09:00:00.000Z' },
  ]);
  listGoals.mockResolvedValue({
    date: todayDateString(),
    goals: [
      { id: 11, title: 'Review PR', completed: true, goalDate: todayDateString() },
      { id: 12, title: 'Write tests', completed: false, goalDate: todayDateString() },
    ],
  });
}

describe('Universal Inbox page', () => {
  it('lists pending captures and saves a new note capture to the inbox', async () => {
    const user = userEvent.setup();
    renderInbox();

    expect(await screen.findByText('Meeting follow-up')).toBeInTheDocument();
    expect(listInbox).toHaveBeenCalledWith({ status: 'pending', limit: 50 });
    expect(getInboxCounts).toHaveBeenCalled();

    await user.type(screen.getByLabelText('Title'), 'Call notes');
    await user.type(screen.getByLabelText(/^Text/), 'Follow up next week.');
    await user.click(screen.getByRole('button', { name: 'Add note to inbox' }));

    expect(createInboxItem).toHaveBeenCalledWith({
      type: 'note',
      title: 'Call notes',
      content: 'Follow up next week.',
    });
    expect(await screen.findByText('Call notes')).toBeInTheDocument();
    expect(toastSuccess()).toHaveBeenCalledWith('Captured to inbox');
  });

  it('validates link URL and organizes a capture as a task', async () => {
    const user = userEvent.setup();
    listInbox.mockResolvedValue({
      items: [{ ...PENDING_NOTE, id: 3, type: 'task', title: 'Pay invoices', content: '' }],
      pagination: { total: 1 },
    });
    renderInbox();
    await screen.findByText('Pay invoices');

    await user.click(screen.getByRole('tab', { name: /Link/ }));
    await user.click(screen.getByRole('button', { name: 'Save link to inbox' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a full http:// or https:// URL.');
    expect(createInboxItem).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Save as task' }));
    await waitFor(() =>
      expect(organizeInboxItem).toHaveBeenCalledWith(3, { target: 'task' }),
    );
    expect(await screen.findByText('Inbox zero')).toBeInTheDocument();
  });

  it('uploads a file capture and offers download plus save-as-note', async () => {
    const user = userEvent.setup();
    listInbox.mockResolvedValue({ items: [], pagination: { total: 0 } });
    getInboxCounts.mockResolvedValue({ pending: 0, organized: 0, total: 0, byType: {} });
    renderInbox();
    await screen.findByText('Inbox zero');

    await user.click(screen.getByRole('tab', { name: /File/ }));
    const file = new File(['hello'], 'invoice.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText('File', { selector: 'input' }), file);
    await user.type(screen.getByLabelText(/^Label/), 'Invoice');
    await user.click(screen.getByRole('button', { name: 'Upload file to inbox' }));

    expect(uploadInboxFile).toHaveBeenCalledWith(file, 'Invoice');
    expect(await screen.findByText('Invoice')).toBeInTheDocument();
    const download = screen.getByRole('link', { name: /Download/ });
    expect(download).toHaveAttribute('href', '/api/inbox/8/file');
    expect(screen.queryByRole('button', { name: 'Save as task' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Save as note' }));
    await waitFor(() =>
      expect(organizeInboxItem).toHaveBeenCalledWith(8, { target: 'note' }),
    );
  });

  it('edits a pending capture and deletes one after confirmation', async () => {
    const user = userEvent.setup();
    renderInbox();
    await screen.findByText('Meeting follow-up');

    await user.click(screen.getByRole('button', { name: 'Edit Meeting follow-up' }));
    const titleInput = within(screen.getByTestId('inbox-item')).getByLabelText('Title');
    await user.clear(titleInput);
    await user.type(titleInput, 'Updated capture');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(updateInboxItem).toHaveBeenCalledWith(1, {
      title: 'Updated capture',
      content: 'Send the recap to the team.',
    });
    expect(await screen.findByText('Updated capture')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete Updated capture' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete inbox item?' });
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }));

    expect(deleteInboxItem).toHaveBeenCalledWith(1);
    await waitFor(() => expect(screen.queryByText('Updated capture')).not.toBeInTheDocument());
  });

  it('switches status tabs and filters by type', async () => {
    const user = userEvent.setup();
    listInbox.mockResolvedValue({ items: [], pagination: { total: 0 } });
    renderInbox();
    await screen.findByText('Inbox zero');

    await user.click(screen.getByRole('tab', { name: /Organized/ }));
    await waitFor(() =>
      expect(listInbox).toHaveBeenLastCalledWith({ status: 'organized', limit: 50 }),
    );

    await user.selectOptions(screen.getByLabelText('Filter by type'), 'link');
    await waitFor(() =>
      expect(listInbox).toHaveBeenLastCalledWith({
        status: 'organized',
        type: 'link',
        limit: 50,
      }),
    );
  });
});

function toastSuccess() {
  return jest.requireMock('react-hot-toast').default.success;
}

describe('Smart Daily Dashboard', () => {
  it('shows today, overdue, goals, events, recent notes and inbox preview', async () => {
    useTaskMocks();
    listInbox.mockResolvedValue({ items: [PENDING_NOTE], pagination: { total: 2 } });
    getInboxCounts.mockResolvedValue({ pending: 2, organized: 1, total: 3, byType: {} });

    render(
      <MemoryRouter>
        <DailyDashboard />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Ship dashboard')).toBeInTheDocument();
    expect(screen.getByText('Late task')).toBeInTheDocument();
    expect(screen.getByText('Review PR')).toBeInTheDocument();
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Daily goal progress' })).toHaveAttribute(
      'aria-valuenow',
      '50',
    );
    expect(screen.getByText('Design sync')).toBeInTheDocument();
    expect(screen.getByText('Release notes')).toBeInTheDocument();
    expect(screen.getByText('2 captures are waiting to be organized')).toBeInTheDocument();
    expect(screen.getByText('Meeting follow-up')).toBeInTheDocument();
  });

  it('completes a task and adds, toggles and deletes daily goals', async () => {
    useTaskMocks();
    listInbox.mockResolvedValue({ items: [], pagination: { total: 0 } });
    getInboxCounts.mockResolvedValue({ pending: 0, organized: 0, total: 0, byType: {} });
    updateTask.mockResolvedValue({ id: 1, status: 'completed' });
    createGoal.mockResolvedValue({
      id: 13,
      title: 'Stretch',
      completed: false,
      goalDate: todayDateString(),
    });
    updateGoal.mockImplementation(async (id, patch) => ({
      id,
      title: 'Write tests',
      completed: true,
      goalDate: todayDateString(),
      ...patch,
    }));
    deleteGoal.mockResolvedValue(undefined);

    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <DailyDashboard />
      </MemoryRouter>,
    );

    await screen.findByText('Ship dashboard');
    await user.click(screen.getByRole('button', { name: 'Complete task: Ship dashboard' }));
    expect(updateTask).toHaveBeenCalledWith(1, { status: 'completed' });
    await waitFor(() => expect(screen.queryByText('Ship dashboard')).not.toBeInTheDocument());

    await user.click(screen.getByRole('checkbox', { name: 'Write tests' }));
    expect(updateGoal).toHaveBeenCalledWith(12, { completed: true });

    await user.type(screen.getByLabelText('Add a goal for today'), 'Stretch');
    await user.click(screen.getByRole('button', { name: 'Add goal' }));
    expect(createGoal).toHaveBeenCalledWith({
      title: 'Stretch',
      goalDate: todayDateString(),
    });
    expect(await screen.findByText('Stretch')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete goal: Review PR' }));
    expect(deleteGoal).toHaveBeenCalledWith(11);
    await waitFor(() => expect(screen.queryByText('Review PR')).not.toBeInTheDocument());
  });
});
