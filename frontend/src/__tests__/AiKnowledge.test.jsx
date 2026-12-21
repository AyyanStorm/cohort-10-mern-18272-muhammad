import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import {
  askNotes,
  getDuplicateNotes,
  getOrganizeSuggestions,
  getRelatedNotes,
  searchAiNotes,
} from '../api/ai.js';
import { listNotes } from '../api/notes.js';
import AiKnowledgeStudio from '../components/AiKnowledgeStudio.jsx';

jest.mock('../api/ai.js', () => ({
  askNotes: jest.fn(),
  searchAiNotes: jest.fn(),
  getRelatedNotes: jest.fn(),
  getDuplicateNotes: jest.fn(),
  getOrganizeSuggestions: jest.fn(),
}));
jest.mock('../api/notes.js', () => ({ listNotes: jest.fn() }));
jest.mock('react-hot-toast', () => ({ __esModule: true, default: { success: jest.fn(), error: jest.fn() } }));

describe('AI knowledge studio UI (P4.3)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    listNotes.mockResolvedValue({
      notes: [
        { id: 1, title: 'Project Atlas', locked: false },
        { id: 2, title: 'Secret journal', locked: true },
      ],
    });
    askNotes.mockResolvedValue({
      answer: 'The Project Atlas budget is 45000 dollars.',
      citations: [{ noteId: 1, title: 'Project Atlas', snippet: 'budget is 45000', chunkIndex: 0, score: 0.8 }],
      meta: { local: true, cached: false, provider: 'local' },
      notice: 'Answers use only your own notes.',
    });
    searchAiNotes.mockResolvedValue({
      results: [{ noteId: 1, title: 'Project Atlas', snippet: 'The Project Atlas budget…', score: 0.7 }],
      notice: 'Semantic search only looks at notes in your own workspace.',
    });
    getRelatedNotes.mockResolvedValue({
      noteId: 1,
      related: [{ noteId: 3, title: 'Atlas copy', snippet: 'similar text', score: 0.9 }],
      notice: 'Related notes are suggested from your own notes only.',
    });
    getOrganizeSuggestions.mockResolvedValue({
      noteId: 1,
      tags: [{ name: 'atlas', existing: false }],
      folder: null,
      keywords: ['atlas'],
      notice: 'Suggestions are based on the note text.',
    });
    getDuplicateNotes.mockResolvedValue({
      pairs: [{ first: { id: 1, title: 'Project Atlas' }, second: { id: 3, title: 'Atlas copy' }, similarity: 0.92 }],
      scanned: 4,
      notice: 'Duplicate candidates are pairs of your own notes.',
    });
  });

  function renderStudio() {
    return render(
      <MemoryRouter initialEntries={['/ai']}>
        <Routes>
          <Route path="/ai" element={<AiKnowledgeStudio />} />
          <Route path="/notes/:id" element={<div>Opened note</div>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('asks notes, shows citations and navigates to the source note', async () => {
    const user = userEvent.setup();
    renderStudio();
    await screen.findByRole('option', { name: 'Project Atlas' });
    expect(screen.queryByRole('option', { name: 'Secret journal' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Question'), 'What is the Project Atlas budget?');
    await user.click(screen.getByRole('button', { name: 'Ask notes' }));
    expect(await screen.findByText('The Project Atlas budget is 45000 dollars.')).toBeInTheDocument();
    expect(screen.getByText('budget is 45000')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Project Atlas/ }));
    expect(await screen.findByText('Opened note')).toBeInTheDocument();
  });

  it('renders search, related, organise and duplicate panels', async () => {
    const user = userEvent.setup();
    renderStudio();
    await screen.findByRole('option', { name: 'Project Atlas' });

    await user.type(screen.getByLabelText('Search your notes'), 'Atlas budget');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByText('The Project Atlas budget…')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Related notes' }));
    expect(await screen.findByText('Atlas copy')).toBeInTheDocument();
    expect(getRelatedNotes).toHaveBeenCalledWith('1');

    await user.click(screen.getByRole('button', { name: 'Suggest tags & folder' }));
    expect(await screen.findByText(/Suggested tag:/)).toBeInTheDocument();
    expect(getOrganizeSuggestions).toHaveBeenCalledWith('1');

    await user.click(screen.getByRole('button', { name: 'Find duplicates' }));
    expect(await screen.findByText(/92% similar/)).toBeInTheDocument();
    await waitFor(() => expect(getDuplicateNotes).toHaveBeenCalledTimes(1));
  });
});
