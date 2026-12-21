import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { generateNoteDraft, runWritingAssistant } from '../api/ai.js';
import { createNote } from '../api/notes.js';
import AiWritingStudio from '../components/AiWritingStudio.jsx';
import WritingAssistantPanel from '../components/WritingAssistantPanel.jsx';

jest.mock('../api/ai.js', () => ({
  runWritingAssistant: jest.fn(),
  generateNoteDraft: jest.fn(),
}));
jest.mock('../api/notes.js', () => ({ createNote: jest.fn() }));
jest.mock('react-hot-toast', () => ({ __esModule: true, default: { success: jest.fn(), error: jest.fn() } }));

describe('AI writing UI (P4.2)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('previews a suggestion and only applies it after the user clicks apply', async () => {
    runWritingAssistant.mockResolvedValue({
      action: 'grammar',
      suggestion: 'The team receives notes.',
      meta: { local: true, cached: false, provider: 'local' },
      notice: 'This is a suggestion only — your note is changed only when you apply it.',
    });
    const onApply = jest.fn();
    const user = userEvent.setup();
    render(<WritingAssistantPanel initialText="teh team receives notes" onApply={onApply} />);

    await user.selectOptions(screen.getByLabelText('Action'), 'grammar');
    await user.click(screen.getByRole('button', { name: 'Generate suggestion' }));

    expect(await screen.findByText('Preview')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Apply to note' })).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();
    expect(runWritingAssistant).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'grammar', text: 'teh team receives notes' }),
    );

    await user.click(screen.getByRole('button', { name: 'Apply to note' }));
    expect(onApply).toHaveBeenCalledWith('The team receives notes.');
  });

  it('shows an API error without applying anything', async () => {
    runWritingAssistant.mockRejectedValue({ response: { data: { error: { message: 'AI is disabled' } } } });
    const user = userEvent.setup();
    const onApply = jest.fn();
    render(<WritingAssistantPanel initialText="Some text" onApply={onApply} />);
    await user.click(screen.getByRole('button', { name: 'Generate suggestion' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('AI is disabled');
    expect(onApply).not.toHaveBeenCalled();
  });

  it('generates a prompt-to-note draft preview and saves only on request', async () => {
    generateNoteDraft.mockResolvedValue({
      draft: {
        title: 'Launch checklist',
        content: '<h2>Overview</h2><p>Prepare the launch checklist.</p>',
      },
      notice: 'Draft preview only — nothing has been saved to your notes yet.',
    });
    createNote.mockResolvedValue({ id: 42 });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/ai']}>
        <Routes>
          <Route path="/ai" element={<AiWritingStudio />} />
          <Route path="/notes/:id" element={<div>Opened saved note</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText('What should the note cover?'), 'Launch checklist for MemoSpace');
    await user.click(screen.getByRole('button', { name: 'Generate draft' }));
    expect(await screen.findByText('Draft preview')).toBeInTheDocument();
    expect(screen.getByText('Launch checklist')).toBeInTheDocument();
    expect(createNote).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Save as new note' }));
    await waitFor(() => expect(createNote).toHaveBeenCalledWith({
      title: 'Launch checklist',
      content: '<h2>Overview</h2><p>Prepare the launch checklist.</p>',
    }));
    expect(await screen.findByText('Opened saved note')).toBeInTheDocument();
  });
});
