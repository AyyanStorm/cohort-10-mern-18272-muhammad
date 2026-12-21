import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import {
  applyAiTasks,
  extractAiTasks,
  organizeAiNotes,
  summarizeAiMeeting,
} from '../api/ai.js';
import { createNote, listNotes } from '../api/notes.js';
import { listTranscripts } from '../api/transcripts.js';
import AiExtractionStudio from '../components/AiExtractionStudio.jsx';

jest.mock('../api/ai.js', () => ({
  extractAiTasks: jest.fn(),
  applyAiTasks: jest.fn(),
  summarizeAiMeeting: jest.fn(),
  organizeAiNotes: jest.fn(),
  summarizeAiAudio: jest.fn(),
}));
jest.mock('../api/notes.js', () => ({ listNotes: jest.fn(), createNote: jest.fn() }));
jest.mock('../api/transcripts.js', () => ({ listTranscripts: jest.fn() }));
jest.mock('react-hot-toast', () => ({ __esModule: true, default: { success: jest.fn(), error: jest.fn() } }));

describe('AI extraction studio UI (P4.4)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listNotes.mockResolvedValue({ notes: [{ id: 7, title: 'Weekly sync', locked: false }] });
    listTranscripts.mockResolvedValue([{ id: 3, title: 'Client call', content: 'Transcript body' }]);
    extractAiTasks.mockResolvedValue({
      items: [
        { title: 'Send the launch email', priority: 'high', dueDate: '2026-12-24', sourceQuote: '- [ ] Send the launch email' },
        { title: 'Fix urgent login bug', priority: 'urgent', dueDate: null, sourceQuote: 'TODO: Fix urgent login bug' },
      ],
      source: { type: 'note', id: 7, title: 'Weekly sync' },
      notice: 'Review the tasks first — nothing is added to your tasks or inbox until you choose.',
    });
    applyAiTasks.mockResolvedValue({ destination: 'tasks', count: 2, created: [] });
    summarizeAiMeeting.mockResolvedValue({
      summary: 'The team agreed to keep the current plan.',
      attendees: ['Ali', 'Sara'],
      decisions: ['Keep the current plan'],
      actionItems: [{ title: 'Send launch email', priority: 'high', dueDate: null }],
      keyPoints: ['Launch in March'],
      source: { type: 'note', id: 7, title: 'Weekly sync' },
      meta: { local: true, provider: 'local' },
    });
    organizeAiNotes.mockResolvedValue({
      title: 'Organised weekly sync',
      content: '<h2>Summary</h2><p>Organised text</p>',
      source: { type: 'note', id: 7, title: 'Weekly sync' },
      meta: { local: true, provider: 'local' },
      notice: 'Preview only — save it as a new note from the editor or AI Studio when you are happy with it.',
    });
    createNote.mockResolvedValue({ id: 99 });
  });

  function renderStudio() {
    return render(
      <MemoryRouter initialEntries={['/ai']}>
        <Routes>
          <Route path="/ai" element={<AiExtractionStudio />} />
          <Route path="/tasks" element={<div>Tasks page</div>} />
          <Route path="/notes/:id" element={<div>Saved note page</div>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('extracts tasks into an editable preview and only applies after clicking', async () => {
    const user = userEvent.setup();
    renderStudio();
    await screen.findByRole('option', { name: 'Weekly sync' });
    await user.click(screen.getByRole('button', { name: 'Extract tasks' }));
    expect(await screen.findByText('Extracted tasks')).toBeInTheDocument();
    const titleInput = screen.getByLabelText('Task title 1');
    expect(titleInput).toHaveValue('Send the launch email');
    expect(applyAiTasks).not.toHaveBeenCalled();

    await user.clear(titleInput);
    await user.type(titleInput, 'Send the updated launch email');
    await user.click(screen.getByRole('button', { name: 'Add to Tasks' }));
    await waitFor(() => expect(applyAiTasks).toHaveBeenCalledTimes(1));
    const payload = applyAiTasks.mock.calls[0][0];
    expect(payload.destination).toBe('tasks');
    expect(payload.noteId).toBe(7);
    expect(payload.items[0].title).toBe('Send the updated launch email');
    expect(await screen.findByText('Tasks page')).toBeInTheDocument();
  });

  it('shows meeting summary sections and saves an organised note only on request', async () => {
    const user = userEvent.setup();
    renderStudio();
    await screen.findByRole('option', { name: 'Weekly sync' });
    await user.click(screen.getByRole('button', { name: 'Meeting summary' }));
    expect(await screen.findByText('The team agreed to keep the current plan.')).toBeInTheDocument();
    expect(screen.getByText('Keep the current plan')).toBeInTheDocument();
    expect(screen.getByText('Send launch email')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Organise notes' }));
    expect(await screen.findByText('Organised note preview')).toBeInTheDocument();
    expect(createNote).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Save as new note' }));
    await waitFor(() => expect(createNote).toHaveBeenCalledWith({
      title: 'Organised weekly sync',
      content: '<h2>Summary</h2><p>Organised text</p>',
    }));
    expect(await screen.findByText('Saved note page')).toBeInTheDocument();
  });
});
