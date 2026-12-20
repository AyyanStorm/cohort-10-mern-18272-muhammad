import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { createNote, getNote, updateNote } from '../api/notes.js';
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
jest.mock('../api/categories.js', () => ({
  listCategories: jest
    .fn()
    .mockResolvedValue([
      { id: 1, name: 'Work', noteCount: 1 },
      { id: 2, name: 'Personal', noteCount: 0 },
    ]),
  createCategory: jest.fn(),
  renameCategory: jest.fn(),
  deleteCategory: jest.fn(),
}));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));
jest.mock('../components/RichTextEditor.jsx', () => ({
  __esModule: true,
  default: ({ onChange, initialContent = '' }) => (
    <textarea
      aria-label="Note content"
      defaultValue={initialContent}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

const NOTE = {
  id: 7,
  title: 'Existing note',
  content: '<p>Hello world</p>',
  folder: 'Work',
  updated_at: '2026-01-05T10:00:00.000Z',
  pinned: true,
  favorite: false,
  tags: [{ id: 1, name: 'ops' }],
};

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

describe('NoteEditor workspace enhancements', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getNote.mockResolvedValue(NOTE);
    updateNote.mockImplementation(async (id, patch) => ({ ...NOTE, ...patch }));
  });

  it('shows updated timestamp, word/character counts, category and pin/favorite controls', async () => {
    const user = userEvent.setup();
    renderEditor('/notes/7');

    expect(await screen.findByLabelText('Title')).toHaveValue('Existing note');
    const stats = document.querySelector('.editor-stats');
    expect(stats).toHaveTextContent('2 words');
    expect(stats).toHaveTextContent('11 characters');
    expect(screen.getByText(/Updated/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Category/)).toHaveValue('Work');

    await user.click(screen.getByRole('button', { name: 'Unpin note' }));
    await waitFor(() => expect(updateNote).toHaveBeenCalledWith(7, { pinned: false }));

    await user.click(screen.getByRole('button', { name: 'Add to favorites' }));
    await waitFor(() => expect(updateNote).toHaveBeenCalledWith(7, { favorite: true }));
  });

  it('saves the current note with Ctrl+S', async () => {
    const user = userEvent.setup();
    renderEditor('/notes/7');
    await screen.findByLabelText('Title');

    await user.keyboard('{Control>}s{/Control}');

    await waitFor(() =>
      expect(updateNote).toHaveBeenCalledWith(7, {
        title: 'Existing note',
        content: '<p>Hello world</p>',
        folder: 'Work',
      }),
    );
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  });

  it('creates a new note with pin and favorite already set', async () => {
    const user = userEvent.setup();
    createNote.mockResolvedValue({ id: 12, title: 'Pinned idea' });
    renderEditor('/notes/new');

    await user.type(screen.getByLabelText('Title'), 'Pinned idea');
    await user.click(screen.getByRole('button', { name: 'Pin note' }));
    await user.click(screen.getByRole('button', { name: 'Add to favorites' }));
    await user.click(screen.getByRole('button', { name: 'Save note' }));

    expect(createNote).toHaveBeenCalledWith({
      title: 'Pinned idea',
      content: '',
      folder: '',
      pinned: true,
      favorite: true,
    });
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  });
});
