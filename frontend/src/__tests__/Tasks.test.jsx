import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { getNote, listNotes, updateNote } from '../api/notes.js';
import {
  bulkTasks,
  convertTaskToNote,
  createTask,
  deleteTask,
  getTaskMeta,
  getTaskSummary,
  listTasks,
  updateTask,
} from '../api/tasks.js';
import Tasks from '../pages/Tasks.jsx';

jest.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: { id: 1, email: 'ayyan@example.com' } }),
}));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));
jest.mock('../api/tasks.js', () => ({
  listTasks: jest.fn(),
  getTaskSummary: jest.fn(),
  getTaskMeta: jest.fn(),
  createTask: jest.fn(),
  updateTask: jest.fn(),
  deleteTask: jest.fn(),
  archiveTask: jest.fn(),
  unarchiveTask: jest.fn(),
  restoreTask: jest.fn(),
  permanentlyDeleteTask: jest.fn(),
  duplicateTask: jest.fn(),
  convertTaskToNote: jest.fn(),
  bulkTasks: jest.fn(),
}));
jest.mock('../api/notes.js', () => ({
  listNotes: jest.fn().mockResolvedValue({ notes: [] }),
  getNote: jest.fn(),
  updateNote: jest.fn(),
}));
jest.mock('../api/categories.js', () => ({
  listCategories: jest.fn().mockResolvedValue([]),
}));
jest.mock('../api/tags.js', () => ({
  listTags: jest.fn().mockResolvedValue({ tags: [] }),
  attachTagToNote: jest.fn(),
  detachTagFromNote: jest.fn(),
}));

const PENDING = {
  id: 1,
  note_id: 11,
  title: 'Write proposal',
  description: 'Draft the scope and pricing.',
  status: 'pending',
  priority: 'high',
  start_date: null,
  due_date: '2027-01-15',
  subtasks: [{ id: 1, title: 'Outline', is_completed: false, position: 0 }],
  subtask_count: 1,
  completed_subtask_count: 0,
  note: { id: 11, title: 'Proposal note', category: 'Work', tags: [] },
  tags: [],
};
const IN_PROGRESS = {
  id: 2,
  note_id: 12,
  title: 'Design landing page',
  description: '',
  status: 'in_progress',
  priority: 'medium',
  start_date: null,
  due_date: null,
  subtasks: [],
  subtask_count: 0,
  completed_subtask_count: 0,
  note: { id: 12, title: 'Landing note', category: null, tags: [] },
  tags: [],
};
const COMPLETED = {
  id: 3,
  note_id: 13,
  title: 'Send invoice',
  description: '',
  status: 'completed',
  priority: 'none',
  start_date: null,
  due_date: null,
  subtasks: [],
  subtask_count: 0,
  completed_subtask_count: 0,
  note: { id: 13, title: 'Invoice note', category: null, tags: [] },
  tags: [],
};

const SUMMARY = {
  counts: {
    active: 3,
    pending: 1,
    in_progress: 1,
    completed: 1,
    overdue: 0,
    due_today: 0,
    upcoming: 1,
    today: 1,
    archive: 0,
    trash: 0,
  },
  completionRate: 33,
  upcomingTasks: [PENDING],
};

function renderTasks(initialEntry = '/tasks') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/tasks" element={<Tasks />} />
        <Route path="/" element={<div>Notes dashboard</div>} />
        <Route path="/notes/:id" element={<div>Note editor</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Tasks workspace', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    listTasks.mockResolvedValue({ tasks: [PENDING, IN_PROGRESS, COMPLETED], total: 3 });
    getTaskSummary.mockResolvedValue(SUMMARY);
    getTaskMeta.mockResolvedValue({
      categories: [{ id: 8, name: 'Deep work' }],
      tags: [{ id: 9, name: 'focus' }],
    });
    convertTaskToNote.mockResolvedValue({
      task: { ...PENDING, note_id: 77 },
      note: { id: 77, title: 'Write proposal' },
      linked: true,
    });
    createTask.mockImplementation(async (payload) => ({
      id: 9,
      note_id: payload.note_id ?? 99,
      status: payload.status ?? 'pending',
      ...payload,
    }));
    updateTask.mockResolvedValue({ ...PENDING, status: 'completed' });
    deleteTask.mockResolvedValue(undefined);
    bulkTasks.mockResolvedValue({ updated: 1 });
    listNotes.mockResolvedValue({ notes: [] });
    updateNote.mockResolvedValue({});
  });

  it('shows tasks grouped in the kanban board with a progress summary', async () => {
    renderTasks();

    expect(await screen.findByRole('region', { name: 'Pending tasks' })).toBeInTheDocument();
    expect(screen.getByText('Write proposal')).toBeInTheDocument();
    expect(screen.getByText('Design landing page')).toBeInTheDocument();
    expect(screen.getByText('Send invoice')).toBeInTheDocument();

    expect(within(screen.getByRole('region', { name: 'Pending tasks' })).getByText('Write proposal')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'In Progress tasks' })).getByText(
        'Design landing page',
      ),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Completed tasks' })).getByText('Send invoice'),
    ).toBeInTheDocument();

    expect(listTasks).toHaveBeenCalledWith(
      expect.objectContaining({ view: 'active', sort: 'due_asc', limit: 500 }),
    );
    const progress = screen.getByRole('progressbar', { name: 'Task completion' });
    expect(progress).toHaveAttribute('aria-valuenow', '33');
    expect(screen.getByText('1 of 3 active tasks completed')).toBeInTheDocument();
  });

  it('supports list view, multi-select and bulk status updates', async () => {
    const user = userEvent.setup();
    renderTasks();

    await screen.findByText('Write proposal');
    await user.click(screen.getByRole('button', { name: 'List view' }));
    expect(screen.getByLabelText('Task list')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Select' }));
    expect(screen.getByRole('region', { name: 'Bulk actions' })).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Select Write proposal' }));
    expect(screen.getByText('1 selected')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Bulk change status'), 'in_progress');

    await waitFor(() => {
      expect(bulkTasks).toHaveBeenCalledWith({
        ids: [1],
        action: 'status',
        value: 'in_progress',
      });
    });
    expect(toast.success).toHaveBeenCalledWith('Updated status for 1 task');
    await waitFor(() => expect(listTasks).toHaveBeenCalledTimes(2));
  });

  it('moves a task between columns with drag and drop', async () => {
    renderTasks();

    await screen.findByText('Write proposal');
    const card = screen.getByText('Write proposal').closest('article');
    const targetColumn = screen.getByRole('region', { name: 'In Progress tasks' });
    const store = new Map();
    const dataTransfer = {
      effectAllowed: '',
      dropEffect: '',
      setData: (type, value) => store.set(type, String(value)),
      getData: (type) => store.get(type) ?? '',
    };

    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(targetColumn, { dataTransfer });
    fireEvent.drop(targetColumn, { dataTransfer });

    await waitFor(() => expect(updateTask).toHaveBeenCalledWith(1, { status: 'in_progress' }));
    expect(toast.success).toHaveBeenCalledWith('Moved to In Progress');
  });

  it('updates a task status from the card select', async () => {
    const user = userEvent.setup();
    renderTasks();

    await screen.findByText('Write proposal');
    await user.selectOptions(screen.getByLabelText('Status for Write proposal'), 'completed');

    await waitFor(() => expect(updateTask).toHaveBeenCalledWith(1, { status: 'completed' }));
    expect(toast.success).toHaveBeenCalledWith('Moved to Completed');
    await waitFor(() => expect(listTasks).toHaveBeenCalledTimes(2));
  });

  it('moves a task to trash from the card actions menu', async () => {
    const user = userEvent.setup();
    renderTasks();

    await screen.findByText('Write proposal');
    await user.click(screen.getByRole('button', { name: 'Task actions for Write proposal' }));
    await user.click(screen.getByRole('menuitem', { name: 'Move to Trash' }));

    await waitFor(() => expect(deleteTask).toHaveBeenCalledWith(1));
    expect(toast.success).toHaveBeenCalledWith('Task moved to Trash');
  });

  it('creates a task from the quick add field', async () => {
    const user = userEvent.setup();
    renderTasks();

    await screen.findByText('Write proposal');
    await user.type(screen.getByLabelText('Quick add a task'), 'Follow up with client');
    await user.click(screen.getByRole('button', { name: 'Add task' }));

    await waitFor(() =>
      expect(createTask).toHaveBeenCalledWith({ title: 'Follow up with client', status: 'pending' }),
    );
    expect(toast.success).toHaveBeenCalledWith('Task added');
    await waitFor(() => expect(listTasks).toHaveBeenCalledTimes(2));
  });

  it('creates a task from the dialog with checklist items', async () => {
    const user = userEvent.setup();
    renderTasks();

    await screen.findByText('Write proposal');
    await user.click(screen.getByRole('button', { name: 'New task' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a task' });

    await user.type(within(dialog).getByLabelText(/Title/), 'Plan launch');
    await user.type(within(dialog).getByLabelText('Description'), 'Coordinate the release.');
    await user.selectOptions(within(dialog).getByLabelText('Priority'), 'high');
    await user.type(within(dialog).getByLabelText('New checklist item'), 'Draft copy');
    await user.click(within(dialog).getByRole('button', { name: 'Add item' }));
    await user.click(within(dialog).getByRole('button', { name: 'Create task' }));

    await waitFor(() => {
      const payload = createTask.mock.calls[0][0];
      expect(payload).toMatchObject({
        title: 'Plan launch',
        description: 'Coordinate the release.',
        status: 'pending',
        priority: 'high',
        start_date: null,
        due_date: null,
        subtasks: [
          { title: 'Draft copy', is_completed: false, position: 0 },
        ],
      });
      expect(payload).not.toHaveProperty('note_id');
    });
    expect(toast.success).toHaveBeenCalledWith('Task created');
  });

  it('opens the create dialog pre-linked when arriving from a note', async () => {
    const user = userEvent.setup();
    getNote.mockResolvedValue({
      id: 12,
      title: 'Client brief',
      folder: 'Work',
      tags: [{ id: 3, name: 'client' }],
    });
    renderTasks('/tasks?new=1&noteId=12');

    const dialog = await screen.findByRole('dialog', { name: 'Add a task' });
    expect(getNote).toHaveBeenCalledWith(12);
    expect(within(dialog).getByLabelText(/Title/)).toHaveValue('Client brief');
    expect(within(dialog).getByLabelText('Note for this task')).toHaveValue('12');

    await user.click(within(dialog).getByRole('button', { name: 'Create task' }));
    await waitFor(() =>
      expect(createTask).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Client brief', note_id: 12 }),
      ),
    );
  });

  it('creates a standalone task by default with task-only labels, urgent priority and completion', async () => {
    const user = userEvent.setup();
    renderTasks();

    await screen.findByText('Write proposal');
    await user.click(screen.getByRole('button', { name: 'New task' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a task' });

    expect(within(dialog).getByLabelText('Note for this task')).toHaveValue('none');
    await user.type(within(dialog).getByLabelText(/Title/), 'Prepare board deck');
    await user.selectOptions(within(dialog).getByLabelText('Priority'), 'urgent');
    await user.type(within(dialog).getByLabelText('Task category'), 'Deep work');
    await user.type(within(dialog).getByLabelText('Task tags'), 'focus, follow-up, Focus');
    await user.clear(within(dialog).getByLabelText('Completion %'));
    await user.type(within(dialog).getByLabelText('Completion %'), '40');
    await user.click(within(dialog).getByRole('button', { name: 'Create task' }));

    await waitFor(() => {
      const payload = createTask.mock.calls[0][0];
      expect(payload).toMatchObject({
        title: 'Prepare board deck',
        priority: 'urgent',
        task_category: 'Deep work',
        task_tags: ['focus', 'follow-up'],
        progress: 40,
      });
      expect(payload).not.toHaveProperty('note_id');
      expect(payload).not.toHaveProperty('create_note');
    });
  });

  it('filters tasks by task-only category and tag', async () => {
    const user = userEvent.setup();
    renderTasks();

    await screen.findByText('Write proposal');
    await user.click(screen.getByRole('button', { name: 'Filters' }));
    const panel = await screen.findByRole('dialog', { name: 'Filter tasks' });
    await screen.findByRole('option', { name: 'Deep work' });
    await user.selectOptions(within(panel).getByLabelText('Task category'), '8');
    await user.selectOptions(within(panel).getByLabelText('Task tag'), '9');
    await user.click(within(panel).getByRole('button', { name: 'Apply filters' }));

    await waitFor(() =>
      expect(listTasks).toHaveBeenLastCalledWith(
        expect.objectContaining({ task_category: '8', task_tag: '9' }),
      ),
    );
  });

  it('converts a task into a linked note from the card menu', async () => {
    const user = userEvent.setup();
    renderTasks();

    await screen.findByText('Write proposal');
    await user.click(screen.getByRole('button', { name: 'Task actions for Write proposal' }));
    await user.click(screen.getByRole('menuitem', { name: 'Convert to note' }));

    await waitFor(() => expect(convertTaskToNote).toHaveBeenCalledWith(1));
    expect(toast.success).toHaveBeenCalledWith('Task converted into a linked note');
    expect(await screen.findByText('Note editor')).toBeInTheDocument();
  });

  it('shows an error state and retries loading', async () => {
    const user = userEvent.setup();
    listTasks.mockReset();
    listTasks.mockRejectedValueOnce(new Error('Server exploded'));
    listTasks.mockResolvedValue({ tasks: [PENDING], total: 1 });
    renderTasks();

    expect(await screen.findByText('Server exploded')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Write proposal')).toBeInTheDocument();
    expect(listTasks).toHaveBeenCalledTimes(2);
  });
});
