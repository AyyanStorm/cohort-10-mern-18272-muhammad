import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { createNote, getNote, updateNote } from '../api/notes.js';
import {
  acceptAiSuggestions,
  dismissAiSuggestions,
  refreshAiSuggestions,
} from '../api/notes.js';
import NoteEditor from '../pages/NoteEditor.jsx';

jest.mock('../api/notes.js', () => ({
  createNote: jest.fn(),
  getNote: jest.fn(),
  updateNote: jest.fn(),
  acceptAiSuggestions: jest.fn(),
  dismissAiSuggestions: jest.fn(),
  refreshAiSuggestions: jest.fn(),
  listNoteAttachments: jest.fn().mockResolvedValue([]),
  uploadNoteFile: jest.fn(),
  deleteNoteAttachment: jest.fn(),
}));

jest.mock('../api/tags.js', () => ({
  listTags: jest.fn().mockResolvedValue({ tags: [] }),
  attachTagToNote: jest.fn(),
  detachTagFromNote: jest.fn(),
}));

jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));

jest.mock('../components/RichTextEditor.jsx', () => ({
  __esModule: true,
  default: ({ onChange }) => (
    <textarea aria-label="Note content" onChange={(event) => onChange(event.target.value)} />
  ),
}));

function renderEditor(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/notes/new" element={<NoteEditor />} />
        <Route path="/notes/:id" element={<NoteEditor />} />
        <Route path="/" element={<div>Dashboard page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('NoteEditor', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('creates a new note and returns to the dashboard', async () => {
    createNote.mockResolvedValue({ id: 9, title: 'Fresh', content: '<p>Hello</p>' });
    const user = userEvent.setup();

    renderEditor('/notes/new');
    await user.type(screen.getByLabelText('Title'), 'Fresh');
    await user.type(screen.getByLabelText('Note content'), '<p>Hello</p>');
    await user.click(screen.getByRole('button', { name: 'Save note' }));

    expect(createNote).toHaveBeenCalledWith({ title: 'Fresh', content: '<p>Hello</p>', folder: '' });
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  });

  it('loads an existing note and updates it', async () => {
    getNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>Body</p>' });
    updateNote.mockResolvedValue({ id: 7, title: 'Renamed', content: '<p>Body</p>' });
    const user = userEvent.setup();

    renderEditor('/notes/7');
    const titleInput = await screen.findByLabelText('Title');
    expect(titleInput).toHaveValue('Existing');

    await user.clear(titleInput);
    await user.type(titleInput, 'Renamed');
    await user.click(screen.getByRole('button', { name: 'Save note' }));

    expect(updateNote).toHaveBeenCalledWith(7, {
      title: 'Renamed',
      content: '<p>Body</p>',
      folder: '',
    });
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  });

  it('reports a load error for a missing or forbidden note', async () => {
    getNote.mockRejectedValue({ response: { data: { error: { message: 'Note not found' } } } });

    renderEditor('/notes/404');

    expect(await screen.findByRole('alert')).toHaveTextContent('Note not found');
  });

  it('requires a title or some content', async () => {
    const user = userEvent.setup();

    renderEditor('/notes/new');
    await user.click(screen.getByRole('button', { name: 'Save note' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Add a title or some content before saving',
    );
    expect(createNote).not.toHaveBeenCalled();
  });

  it('saves a note that only has content, so it can be analysed for a title', async () => {
    createNote.mockResolvedValue({ id: 11, title: '', content: '<p>Pasted body</p>' });
    const user = userEvent.setup();

    renderEditor('/notes/new');
    await user.type(screen.getByLabelText('Note content'), '<p>Pasted body</p>');
    await user.click(screen.getByRole('button', { name: 'Save note' }));

    expect(createNote).toHaveBeenCalledWith({
      title: '',
      content: '<p>Pasted body</p>',
      folder: '',
    });
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  });

  it('copies the suggested title into the title field on request', async () => {
    getNote.mockResolvedValueOnce({
      id: 7,
      title: '',
      content: '<p>Body</p>',
      created_at: '2026-01-01T00:00:00.000Z',
      updated_at: '2026-01-01T00:00:00.000Z',
      aiSuggestions: { title: 'Quarterly planning notes', tags: [], folder: '', status: 'done' },
    });
    const user = userEvent.setup();

    renderEditor('/notes/7');
    await screen.findByText('Quarterly planning notes');

    expect(screen.getByLabelText('Title')).toHaveValue('');

    await user.click(screen.getByRole('button', { name: 'Use this title' }));

    expect(screen.getByLabelText('Title')).toHaveValue('Quarterly planning notes');
  });

  it('asks before discarding unsaved changes', async () => {
    const user = userEvent.setup();

    renderEditor('/notes/new');
    await user.type(screen.getByLabelText('Title'), 'Unsaved');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('dialog', { name: 'Discard changes?' })).toBeInTheDocument();
  });

  describe('AI suggestions', () => {
    const baseNote = {
      id: 7,
      title: 'Existing',
      content: '<p>Body</p>',
    };

    it('renders suggested tags as chips', async () => {
      getNote.mockResolvedValueOnce({
        ...baseNote,
        aiSuggestions: { title: 'Better title', tags: ['planning', 'design-team'], folder: 'Work', status: 'done' },
      });

      renderEditor('/notes/7');

      expect(await screen.findByText('planning')).toBeInTheDocument();
      expect(screen.getByText('design-team')).toBeInTheDocument();
      expect(screen.getByText('Work')).toBeInTheDocument();
    });

    it('shows a suggested title even when there are no tags or folder', async () => {
      getNote.mockResolvedValueOnce({
        ...baseNote,
        aiSuggestions: { title: 'Quarterly planning notes', tags: [], folder: '', status: 'done' },
      });

      renderEditor('/notes/7');

      expect(await screen.findByText('Quarterly planning notes')).toBeInTheDocument();
      expect(screen.getByText(/Suggested title:/)).toBeInTheDocument();
    });

    it('explains when a note is too short to analyse', async () => {
      getNote.mockResolvedValueOnce({
        ...baseNote,
        aiSuggestions: { title: '', tags: [], folder: '', status: 'done' },
      });

      renderEditor('/notes/7');

      expect(await screen.findByText(/under 30 characters/)).toBeInTheDocument();
    });

    it('shows an analyzing indicator while the note is pending', async () => {
      getNote.mockResolvedValue({
        ...baseNote,
        aiSuggestions: { title: '', tags: [], folder: '', status: 'pending' },
      });

      renderEditor('/notes/8');

      expect(await screen.findByText('Analyzing…')).toBeInTheDocument();
    });

    it('accepts suggestions through the API', async () => {
      const user = userEvent.setup();
      getNote.mockResolvedValue({
        ...baseNote,
        aiSuggestions: { title: '', tags: ['planning'], folder: 'Work', status: 'done' },
      });
      acceptAiSuggestions.mockResolvedValue({
        ...baseNote,
        aiSuggestions: { title: '', tags: ['planning'], folder: 'Work', status: 'done' },
      });

      renderEditor('/notes/7');
      await user.click(await screen.findByRole('button', { name: 'Accept suggestions' }));

      expect(acceptAiSuggestions).toHaveBeenCalledWith(7, { tags: ['planning'], folder: 'Work' });
    });

    it('dismisses suggestions and hides the chips', async () => {
      const user = userEvent.setup();
      getNote.mockResolvedValue({
        ...baseNote,
        aiSuggestions: { title: '', tags: ['planning'], folder: '', status: 'done' },
      });
      dismissAiSuggestions.mockResolvedValue({
        ...baseNote,
        aiSuggestions: { title: '', tags: [], folder: '', status: 'disabled' },
      });

      renderEditor('/notes/7');
      expect(await screen.findByText('planning')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Dismiss' }));

      await waitFor(() => {
        expect(screen.queryByText('planning')).not.toBeInTheDocument();
      });
      expect(dismissAiSuggestions).toHaveBeenCalledWith(7);
      // The panel stays available so the analysis can be requested again.
      expect(screen.getByRole('button', { name: 'Generate suggestions' })).toBeInTheDocument();
    });

    it('re-runs the analysis from the panel', async () => {
      const user = userEvent.setup();
      getNote.mockResolvedValue({
        ...baseNote,
        aiSuggestions: { title: '', tags: [], folder: '', status: 'disabled' },
      });
      refreshAiSuggestions.mockResolvedValue({
        queued: true,
        note: {
          ...baseNote,
          aiSuggestions: { title: '', tags: [], folder: '', status: 'pending' },
        },
      });

      renderEditor('/notes/7');
      await user.click(
        await screen.findByRole('button', { name: 'Generate suggestions' }),
      );

      expect(refreshAiSuggestions).toHaveBeenCalledWith(7);
      expect(await screen.findByText('Analyzing…')).toBeInTheDocument();
    });
  });

  describe('content autosave', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('saves the body only after two seconds of inactivity', async () => {
      getNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>Old</p>' });
      updateNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>New body</p>' });

      renderEditor('/notes/7');
      const content = await screen.findByLabelText('Note content');

      jest.useFakeTimers();
      fireEvent.change(content, { target: { value: '<p>New</p>' } });

      await act(async () => {
        jest.advanceTimersByTime(1500);
      });
      expect(updateNote).not.toHaveBeenCalled();

      // A second keystroke restarts the wait.
      fireEvent.change(content, { target: { value: '<p>New body</p>' } });
      await act(async () => {
        jest.advanceTimersByTime(1999);
      });
      expect(updateNote).not.toHaveBeenCalled();

      await act(async () => {
        jest.advanceTimersByTime(1);
      });
      expect(updateNote).toHaveBeenCalledTimes(1);
      expect(updateNote).toHaveBeenCalledWith(7, { content: '<p>New body</p>' });
    });

    it('does not autosave when the body is untouched', async () => {
      getNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>Old</p>' });

      renderEditor('/notes/7');
      const content = await screen.findByLabelText('Note content');

      jest.useFakeTimers();
      fireEvent.change(content, { target: { value: '<p>Old</p>' } });

      await act(async () => {
        jest.advanceTimersByTime(3000);
      });
      expect(updateNote).not.toHaveBeenCalled();
    });
  });

  describe('save status and unload warning', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('shows Saving… while the autosave is in flight, then Saved with a timestamp', async () => {
      getNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>Old</p>' });
      let resolveSave;
      updateNote.mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveSave = resolve;
          }),
      );

      renderEditor('/notes/7');
      const content = await screen.findByLabelText('Note content');

      jest.useFakeTimers();
      fireEvent.change(content, { target: { value: '<p>New body</p>' } });

      await act(async () => {
        jest.advanceTimersByTime(2000);
      });
      expect(updateNote).toHaveBeenCalledWith(7, { content: '<p>New body</p>' });
      expect(screen.getByTestId('save-status')).toHaveTextContent('Saving…');

      await act(async () => {
        resolveSave({ id: 7, title: 'Existing', content: '<p>New body</p>' });
      });
      const status = screen.getByTestId('save-status');
      expect(status).toHaveTextContent(/Saved at \d{1,2}:\d{2}\s?(AM|PM)/);
      expect(status.querySelector('time')).toHaveAttribute('dateTime');
      expect(status).not.toHaveTextContent('Saving…');
    });

    it('shows "Couldn\'t save — retry" with a Retry button on failure, and retry saves again', async () => {
      getNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>Old</p>' });
      updateNote.mockRejectedValueOnce(new Error('network down'));
      updateNote.mockResolvedValueOnce({ id: 7, title: 'Existing', content: '<p>New body</p>' });

      renderEditor('/notes/7');
      const content = await screen.findByLabelText('Note content');

      jest.useFakeTimers();
      fireEvent.change(content, { target: { value: '<p>New body</p>' } });

      await act(async () => {
        jest.advanceTimersByTime(2000);
      });
      expect(updateNote).toHaveBeenCalledTimes(1);
      const status = screen.getByTestId('save-status');
      expect(status).toHaveTextContent("Couldn't save — retry");

      // The debounce must not retry on its own while the failure is showing.
      await act(async () => {
        jest.advanceTimersByTime(5000);
      });
      expect(updateNote).toHaveBeenCalledTimes(1);

      const retry = screen.getByRole('button', { name: 'Retry' });
      await act(async () => {
        fireEvent.click(retry);
      });
      expect(updateNote).toHaveBeenCalledTimes(2);
      expect(updateNote).toHaveBeenLastCalledWith(7, { content: '<p>New body</p>' });
      expect(screen.getByTestId('save-status')).toHaveTextContent(/Saved at/);
      expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    });

    it('fires beforeunload while there are unsaved changes and stays quiet when clean', async () => {
      getNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>Old</p>' });

      renderEditor('/notes/7');
      await screen.findByLabelText('Note content');

      // Clean page: no warning.
      const cleanEvent = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(cleanEvent);
      expect(cleanEvent.defaultPrevented).toBe(false);

      // Untouched body typed back to the same value stays clean; a real edit is dirty.
      fireEvent.change(screen.getByLabelText('Title'), {
        target: { value: 'Changed title' },
      });

      const dirtyEvent = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(dirtyEvent);
      expect(dirtyEvent.defaultPrevented).toBe(true);
    });

    it('keeps the draft and shows only the retry status when a save is rate-limited (429)', async () => {
      getNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>Old</p>' });
      updateNote.mockRejectedValue({
        response: { status: 429, data: { error: { code: 'RATE_LIMITED', message: 'Slow down' } } },
      });

      renderEditor('/notes/7');
      const content = await screen.findByLabelText('Note content');

      jest.useFakeTimers();
      fireEvent.change(content, { target: { value: '<p>My unsaved draft</p>' } });

      await act(async () => {
        jest.advanceTimersByTime(2000);
      });

      const status = screen.getByTestId('save-status');
      expect(status).toHaveTextContent("Couldn't save — retry");
      // The rate-limit wording stays in the global toast, never in the status line.
      expect(status).not.toHaveTextContent(/Slow down a little/i);
      // The draft itself is still in the editor.
      expect(content).toHaveValue('<p>My unsaved draft</p>');
    });
  });
});
