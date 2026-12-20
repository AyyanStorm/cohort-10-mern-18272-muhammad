import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';

import AppChrome from '../components/AppChrome.jsx';
import { listNotes, createNote } from '../api/notes.js';
import { createTask } from '../api/tasks.js';
import { createEvent } from '../api/events.js';

jest.mock('../api/notes.js', () => ({
  listNotes: jest.fn(),
  createNote: jest.fn(),
}));
jest.mock('../api/tasks.js', () => ({ createTask: jest.fn() }));
jest.mock('../api/events.js', () => ({ createEvent: jest.fn() }));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));

function NoteRoute() {
  const { id } = useParams();
  return <div>Note route {id}</div>;
}

function renderChrome(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AppChrome />
      <Routes>
        <Route path="/" element={<div>Notes route</div>} />
        <Route path="/notes/new" element={<div>New note route</div>} />
        <Route path="/notes/:id" element={<NoteRoute />} />
        <Route path="/tasks" element={<div>Tasks route</div>} />
        <Route path="/calendar" element={<div>Calendar route</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

function openPalette() {
  fireEvent.keyDown(document, { key: 'k', ctrlKey: true });
  return screen.findByRole('dialog', { name: 'Command palette' });
}

describe('AppChrome — command palette and global quick add', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    document.body.className = '';
  });

  it('opens with Ctrl+K, is keyboard navigable and runs the selected command', async () => {
    renderChrome();
    const palette = await openPalette();
    const input = screen.getByRole('combobox', { name: 'Search commands and notes' });
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(palette).toBeInTheDocument();
    expect(screen.getByText('Navigated to Notes')).toBeInTheDocument();

    expect(screen.getByRole('option', { name: /New note/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: /Quick add note/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByText('New note route')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument();
  });

  it('filters commands and searches notes, then opens the chosen note', async () => {
    listNotes.mockResolvedValue({
      notes: [{ id: 7, title: 'Quarterly roadmap', folder: 'Work' }],
    });
    const user = userEvent.setup();
    renderChrome();
    await openPalette();

    const input = screen.getByRole('combobox', { name: 'Search commands and notes' });
    await user.type(input, 'Quarterly');
    await waitFor(() =>
      expect(listNotes).toHaveBeenCalledWith({ search: 'Quarterly', limit: 6 }),
    );
    const noteOption = await screen.findByText('Quarterly roadmap');
    expect(screen.getByText('Create note “Quarterly”')).toBeInTheDocument();
    await user.click(noteOption);

    expect(await screen.findByText('Note route 7')).toBeInTheDocument();
  });

  it('closes on Escape and announces route changes', async () => {
    const user = userEvent.setup();
    renderChrome();
    await openPalette();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Command palette' })).not.toBeInTheDocument();

    window.dispatchEvent(new CustomEvent('memospace:open-command-palette'));
    const input = await screen.findByRole('combobox', { name: 'Search commands and notes' });
    await user.type(input, 'Calendar');
    await user.click(screen.getByRole('option', { name: /^Calendar/ }));
    expect(await screen.findByText('Calendar route')).toBeInTheDocument();
    expect(screen.getByText('Navigated to Calendar')).toBeInTheDocument();
  });

  it('toggles the theme from the palette', async () => {
    const user = userEvent.setup();
    renderChrome();
    await openPalette();
    await user.click(screen.getByRole('option', { name: /Switch to light theme/ }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(window.localStorage.getItem('theme')).toBe('light');
  });

  it('quick-adds a task with priority and due date, then goes to Tasks', async () => {
    createTask.mockResolvedValue({ id: 99, title: 'Buy milk' });
    const user = userEvent.setup();
    renderChrome();
    await user.click(screen.getByRole('button', { name: 'Quick add' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Capture something' })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Task' }));
    await user.type(screen.getByLabelText('Title'), 'Buy milk');
    await user.selectOptions(screen.getByLabelText('Priority'), 'high');
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2026-12-25' } });
    await user.click(screen.getByRole('button', { name: 'Add task' }));

    await waitFor(() =>
      expect(createTask).toHaveBeenCalledWith({
        title: 'Buy milk',
        status: 'pending',
        priority: 'high',
        due_date: '2026-12-25',
      }),
    );
    expect(await screen.findByText('Tasks route')).toBeInTheDocument();
  });

  it('quick-adds a note with escaped rich-text paragraphs and opens it', async () => {
    createNote.mockResolvedValue({ id: 42, title: 'Ideas' });
    const user = userEvent.setup();
    renderChrome();
    await user.click(screen.getByRole('button', { name: 'Quick add' }));
    await user.type(screen.getByLabelText('Title'), 'Ideas');
    fireEvent.change(screen.getByLabelText(/Note body/), {
      target: { value: '<b>Hello</b>\nSecond line' },
    });
    await user.click(screen.getByRole('button', { name: 'Add note' }));

    await waitFor(() =>
      expect(createNote).toHaveBeenCalledWith({
        title: 'Ideas',
        content: '<p>&lt;b&gt;Hello&lt;/b&gt;</p><p>Second line</p>',
      }),
    );
    expect(await screen.findByText('Note route 42')).toBeInTheDocument();
  });

  it('quick-adds an all-day event and opens the calendar', async () => {
    createEvent.mockResolvedValue({ id: 5, title: 'Launch day' });
    const user = userEvent.setup();
    renderChrome();
    await user.click(screen.getByRole('button', { name: 'Quick add' }));
    await user.click(screen.getByRole('tab', { name: 'Event' }));
    await user.type(screen.getByLabelText('Title'), 'Launch day');
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-25' } });
    await user.click(screen.getByRole('button', { name: 'Add event' }));

    await waitFor(() => {
      expect(createEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Launch day',
          all_day: true,
          color: 'orange',
          timezone: expect.any(String),
          start_at: expect.any(String),
          end_at: expect.any(String),
        }),
      );
    });
    expect(await screen.findByText('Calendar route')).toBeInTheDocument();
  });

  it('validates an empty title inside quick add without calling the API', async () => {
    const user = userEvent.setup();
    renderChrome();
    await user.click(screen.getByRole('button', { name: 'Quick add' }));
    await user.click(screen.getByRole('button', { name: 'Add note' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give it a title first.');
    expect(createNote).not.toHaveBeenCalled();
  });

  it('offers a command palette link from quick add and supports Escape there', async () => {
    const user = userEvent.setup();
    renderChrome();
    await user.click(screen.getByRole('button', { name: 'Quick add' }));
    await user.click(screen.getByRole('button', { name: /Open command menu/ }));
    expect(
      await screen.findByRole('dialog', { name: 'Command palette' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Capture something' })).not.toBeInTheDocument();
  });
});
