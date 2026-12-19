import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import Calendar from '../pages/Calendar.jsx';
import { listEvents, updateEvent, createEvent, deleteEvent } from '../api/events.js';
import { listTasks } from '../api/tasks.js';
import { listNotes } from '../api/notes.js';

jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));

jest.mock('../context/AuthContext.jsx', () => ({
  useAuth: () => ({ user: { id: 1, name: 'Ada Lovelace', email: 'ada@example.com' } }),
}));

jest.mock('../context/NotificationContext.jsx', () => ({
  useNotifications: () => ({ unreadCount: 3 }),
}));

jest.mock('../components/NotificationBell.jsx', () => () => null);

jest.mock('../api/events.js', () => ({
  listEvents: jest.fn(),
  createEvent: jest.fn(),
  updateEvent: jest.fn(),
  deleteEvent: jest.fn(),
}));

jest.mock('../api/tasks.js', () => ({ listTasks: jest.fn() }));
jest.mock('../api/notes.js', () => ({ listNotes: jest.fn() }));

function buildEvent(overrides = {}) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0).toISOString();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 10, 0, 0).toISOString();
  return {
    id: 7,
    title: 'Team planning',
    description: 'Quarterly review',
    location: 'Room 4',
    startAt: start,
    endAt: end,
    allDay: false,
    timezone: 'UTC',
    color: 'green',
    taskId: null,
    noteId: null,
    task: null,
    note: null,
    ...overrides,
  };
}

function renderCalendar() {
  return render(
    <MemoryRouter>
      <Calendar />
    </MemoryRouter>,
  );
}

describe('Calendar page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listEvents.mockResolvedValue({ events: [buildEvent()] });
    listTasks.mockResolvedValue({ tasks: [{ id: 3, title: 'Prepare slides' }] });
    listNotes.mockResolvedValue({ notes: [{ id: 5, title: 'Launch checklist' }] });
    updateEvent.mockResolvedValue(buildEvent({ title: 'Updated planning' }));
    createEvent.mockResolvedValue(buildEvent({ id: 8, title: 'Launch party' }));
    deleteEvent.mockResolvedValue(undefined);
  });

  it('renders the month grid and day agenda from the API and edits an event', async () => {
    renderCalendar();
    await waitFor(() =>
      expect(screen.getByRole('grid', { name: /month view/i })).toBeInTheDocument(),
    );

    const editButton = await screen.findByRole('button', { name: 'Edit event Team planning' });
    expect(editButton).toBeInTheDocument();
    expect(screen.getByText('Team planning', { selector: '.calendar-event__title' })).toBeInTheDocument();

    fireEvent.click(editButton);
    const formTitle = await screen.findByRole('heading', { name: 'Edit event' });
    expect(formTitle).toBeInTheDocument();

    const titleInput = screen.getByLabelText('Title');
    fireEvent.change(titleInput, { target: { value: 'Updated planning' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save event' }));

    await waitFor(() => expect(updateEvent).toHaveBeenCalledTimes(1));
    expect(updateEvent).toHaveBeenCalledWith(
      7,
      expect.objectContaining({
        title: 'Updated planning',
        location: 'Room 4',
        color: 'green',
        all_day: false,
        timezone: 'UTC',
      }),
    );
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Edit event' })).not.toBeInTheDocument(),
    );
  });

  it('creates an all-day event linked to a task and note', async () => {
    renderCalendar();
    await screen.findByRole('button', { name: 'Edit event Team planning' });

    fireEvent.click(screen.getAllByRole('button', { name: /New event/ })[0]);
    expect(await screen.findByRole('heading', { name: 'New event' })).toBeInTheDocument();
    await waitFor(() => expect(listTasks).toHaveBeenCalled());

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Launch party' } });
    fireEvent.click(screen.getByLabelText('All-day event'));
    expect(screen.queryByLabelText('Start time')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Linked task (optional)'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Linked note (optional)'), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create event' }));

    await waitFor(() => expect(createEvent).toHaveBeenCalledTimes(1));
    expect(createEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Launch party',
        all_day: true,
        task_id: 3,
        note_id: 5,
        color: 'orange',
      }),
    );
  });

  it('shows the agenda view and deletes an event after confirmation', async () => {
    renderCalendar();
    await screen.findByRole('button', { name: 'Edit event Team planning' });

    fireEvent.click(screen.getByRole('button', { name: 'Agenda' }));
    expect(await screen.findByText('Team planning', { selector: '.calendar-event-row__title' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Month' }));
    const editButton = await screen.findByRole('button', { name: 'Edit event Team planning' });
    fireEvent.click(editButton);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete event' }));

    const confirm = await screen.findByRole('dialog', { name: 'Delete this event?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Delete event' }));
    await waitFor(() => expect(deleteEvent).toHaveBeenCalledWith(7));
  });

  it('shows a load error with a retry button', async () => {
    listEvents.mockRejectedValueOnce(new Error('Network down'));
    renderCalendar();
    expect(await screen.findByText('Network down')).toBeInTheDocument();
    listEvents.mockResolvedValueOnce({ events: [] });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText(/Nothing scheduled/i)).toBeInTheDocument());
  });
});
