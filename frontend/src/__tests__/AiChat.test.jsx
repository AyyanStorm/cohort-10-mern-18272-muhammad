import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import {
  createAiConversation,
  deleteAiConversation,
  getAiConversation,
  listAiConversations,
  postAiChatMessage,
} from '../api/ai.js';
import { listFiles } from '../api/documents.js';
import { listNotes } from '../api/notes.js';
import AiChatStudio from '../components/AiChatStudio.jsx';

jest.mock('../api/ai.js', () => ({
  listAiConversations: jest.fn(),
  createAiConversation: jest.fn(),
  getAiConversation: jest.fn(),
  deleteAiConversation: jest.fn(),
  postAiChatMessage: jest.fn(),
}));
jest.mock('../api/notes.js', () => ({
  listNotes: jest.fn(),
}));
jest.mock('../api/documents.js', () => ({
  listFiles: jest.fn(),
}));

function renderChat() {
  return render(
    <MemoryRouter initialEntries={['/ai']}>
      <Routes>
        <Route path="/ai" element={<AiChatStudio />} />
        <Route path="/notes/:id" element={<div>Note viewer</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AiChatStudio', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listAiConversations.mockResolvedValue([]);
    listNotes.mockResolvedValue({ notes: [{ id: 5, title: 'Launch budget', locked: false }] });
    listFiles.mockResolvedValue([{ id: 9, file_path: 'proposal.pdf' }]);
    createAiConversation.mockResolvedValue({ id: 21, kind: 'notes', title: 'AI chat', messageCount: 0 });
    getAiConversation.mockResolvedValue({ conversation: { id: 21, title: 'AI chat' }, messages: [] });
    postAiChatMessage.mockResolvedValue({
      conversation: { id: 21, title: 'AI chat', updatedAt: '2026-12-21T10:00:00Z' },
      userMessage: { id: 1, role: 'user', content: 'What is the launch budget?', citations: [] },
      assistantMessage: {
        id: 2,
        role: 'assistant',
        content: 'The launch budget is 45000 dollars.',
        citations: [{ noteId: 5, title: 'Launch budget', page: 1, snippet: 'The launch budget is 45000 dollars.' }],
      },
    });
    deleteAiConversation.mockResolvedValue({});
  });

  it('starts a note-scoped chat, sends a question, shows citations and deletes it', async () => {
    const user = userEvent.setup();
    renderChat();
    await waitFor(() => expect(listNotes).toHaveBeenCalled());

    await user.selectOptions(screen.getByLabelText('New chat about'), 'note');
    await user.click(screen.getByRole('button', { name: /start new chat/i }));
    await waitFor(() => expect(createAiConversation).toHaveBeenCalledWith({ noteId: 5 }));
    expect(await screen.findByLabelText('Question')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Question'), 'What is the launch budget?');
    await user.click(screen.getByRole('button', { name: /^send$/i }));
    expect(await screen.findByText('The launch budget is 45000 dollars.')).toBeInTheDocument();
    expect(postAiChatMessage).toHaveBeenCalledWith(21, 'What is the launch budget?');

    const citation = screen.getByRole('button', { name: /Launch budget · p\.1/ });
    await user.click(citation);
    expect(await screen.findByText('Note viewer')).toBeInTheDocument();
  });

  it('opens an existing document conversation', async () => {
    const user = userEvent.setup();
    listAiConversations.mockResolvedValue([{ id: 30, title: 'proposal.pdf', kind: 'document', messageCount: 2 }]);
    getAiConversation.mockResolvedValue({
      conversation: { id: 30, title: 'proposal.pdf', kind: 'document' },
      messages: [
        { id: 1, role: 'user', content: 'What is the proposal total?', citations: [] },
        { id: 2, role: 'assistant', content: 'The proposal total is 78000 dollars.', citations: [{ attachmentId: 9, noteId: 5, title: 'proposal.pdf', page: 1 }] },
      ],
    });
    renderChat();
    const item = await screen.findByRole('button', { name: /proposal\.pdf/ });
    await user.click(item);
    expect(await screen.findByText(/proposal total is 78000 dollars/i)).toBeInTheDocument();
    expect(getAiConversation).toHaveBeenCalledWith(30);

    await user.click(screen.getByRole('button', { name: /delete chat/i }));
    await waitFor(() => expect(deleteAiConversation).toHaveBeenCalledWith(30));
  });
});
