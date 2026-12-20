import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import NoteEditor from '../pages/NoteEditor.jsx';
import { createNote, getNote, updateNote } from '../api/notes.js';

jest.mock('../api/notes.js', () => ({
  createNote: jest.fn(),
  getNote: jest.fn(),
  updateNote: jest.fn(),
  acceptAiSuggestions: jest.fn(),
  dismissAiSuggestions: jest.fn(),
  refreshAiSuggestions: jest.fn(),
  duplicateNote: jest.fn(),
  exportNoteDocx: jest.fn(),
  unlockNote: jest.fn(),
  listNoteAttachments: jest.fn().mockResolvedValue([]),
  uploadNoteFile: jest.fn(),
  deleteNoteAttachment: jest.fn(),
}));
jest.mock('../api/categories.js', () => ({
  listCategories: jest.fn().mockResolvedValue([]),
  createCategory: jest.fn(),
}));
jest.mock('../api/tags.js', () => ({
  listTags: jest.fn().mockResolvedValue({ tags: [] }),
  attachTagToNote: jest.fn(),
  detachTagFromNote: jest.fn(),
}));

jest.mock('react-hot-toast', () => {
  const mockToast = jest.fn();
  mockToast.success = jest.fn();
  mockToast.error = jest.fn();
  return { __esModule: true, default: mockToast };
});

jest.mock('../components/RichTextEditor.jsx', () => ({
  __esModule: true,
  default: ({ initialContent = '', onChange }) => (
    <textarea
      aria-label="Note content"
      defaultValue={initialContent}
      onChange={(event) => onChange(event.target.value)}
    />
  ),
}));

function renderNewNote() {
  return render(
    <MemoryRouter initialEntries={['/notes/new']}>
      <Routes>
        <Route path="/notes/new" element={<NoteEditor />} />
      </Routes>
    </MemoryRouter>,
  );
}

function main() {
  return document.getElementById('main-content');
}

describe('NoteEditor distraction-free focus mode', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
    document.body.className = '';
  });

  it('enters focus mode from the header button and exits with the toolbar button', async () => {
    const user = userEvent.setup();
    renderNewNote();
    expect(main()).not.toHaveClass('note-editor--focus');
    expect(screen.getByRole('button', { name: 'Enter focus mode' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Enter focus mode' }));
    expect(main()).toHaveClass('note-editor--focus');
    expect(document.body).toHaveClass('focus-mode-active');
    expect(window.localStorage.getItem('memospace-focus-mode')).toBe('1');
    const toolbar = screen.getByRole('toolbar', { name: 'Focus mode controls' });
    expect(within(toolbar).getByText('Focus mode')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Exit focus mode' })).toBeInTheDocument();
    // Writing controls stay available while the surrounding chrome is hidden.
    expect(screen.getByLabelText('Title')).toBeInTheDocument();
    expect(screen.getByLabelText('Note content')).toBeInTheDocument();

    await user.click(within(toolbar).getByRole('button', { name: /Exit focus/ }));
    expect(main()).not.toHaveClass('note-editor--focus');
    expect(document.body).not.toHaveClass('focus-mode-active');
    expect(window.localStorage.getItem('memospace-focus-mode')).toBe('0');
    expect(screen.getByRole('button', { name: 'Enter focus mode' })).toBeInTheDocument();
  });

  it('toggles focus mode with Ctrl/Cmd+Shift+F and leaves on Escape', () => {
    renderNewNote();
    fireEvent.keyDown(document, { key: 'F', ctrlKey: true, shiftKey: true });
    expect(main()).toHaveClass('note-editor--focus');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(main()).not.toHaveClass('note-editor--focus');

    fireEvent.keyDown(document, { key: 'f', metaKey: true, shiftKey: true });
    expect(main()).toHaveClass('note-editor--focus');
  });

  it('restores the persisted focus preference on reload and can leave it', async () => {
    window.localStorage.setItem('memospace-focus-mode', '1');
    const user = userEvent.setup();
    renderNewNote();
    expect(main()).toHaveClass('note-editor--focus');
    expect(document.body).toHaveClass('focus-mode-active');

    await user.click(
      within(screen.getByRole('toolbar', { name: 'Focus mode controls' })).getByRole('button', {
        name: /Exit focus/,
      }),
    );
    expect(main()).not.toHaveClass('note-editor--focus');
    expect(window.localStorage.getItem('memospace-focus-mode')).toBe('0');
  });

  it('does not save or navigate while toggling focus mode', () => {
    renderNewNote();
    fireEvent.keyDown(document, { key: 'F', ctrlKey: true, shiftKey: true });
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(createNote).not.toHaveBeenCalled();
    expect(updateNote).not.toHaveBeenCalled();
    expect(getNote).not.toHaveBeenCalled();
  });
});
