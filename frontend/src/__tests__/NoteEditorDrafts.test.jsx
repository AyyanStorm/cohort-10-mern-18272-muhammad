import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import NoteEditor from '../pages/NoteEditor.jsx';
import { createNote, getNote, updateNote } from '../api/notes.js';
import { clearDraft, readDraft, writeDraft } from '../utils/drafts.js';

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
  default: ({ initialContent = '', onChange }) => (
    <textarea
      aria-label="Note content"
      defaultValue={initialContent}
      onChange={(event) => onChange(event.target.value)}
    />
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

describe('NoteEditor crash-recovery drafts', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('restores a new-note draft from sessionStorage and discards it on request', async () => {
    writeDraft(null, {
      title: 'Recovered new note',
      content: '<p>Draft body</p>',
      folder: '',
    });

    renderEditor('/notes/new');
    expect(screen.getByLabelText('Title')).toHaveValue('Recovered new note');
    expect(screen.getByLabelText('Note content')).toHaveValue('<p>Draft body</p>');
    expect(screen.getByTestId('draft-banner')).toHaveTextContent('Unsaved draft recovered');

    await userEvent.setup().click(screen.getByRole('button', { name: 'Discard draft' }));
    expect(screen.getByLabelText('Title')).toHaveValue('');
    expect(screen.getByLabelText('Note content')).toHaveValue('');
    expect(screen.queryByTestId('draft-banner')).not.toBeInTheDocument();
    expect(readDraft(null)).toBeNull();
  });

  it('restores an existing note draft, then reverts to the server copy when discarded', async () => {
    getNote.mockResolvedValue({ id: 7, title: 'Server title', content: '<p>Server body</p>' });
    writeDraft(7, { title: 'Draft title', content: '<p>Draft body</p>', folder: '' });

    renderEditor('/notes/7');
    const titleInput = await screen.findByLabelText('Title');
    expect(titleInput).toHaveValue('Draft title');
    expect(screen.getByLabelText('Note content')).toHaveValue('<p>Draft body</p>');
    expect(screen.getByTestId('draft-banner')).toBeInTheDocument();

    await userEvent.setup().click(screen.getByRole('button', { name: 'Discard draft' }));
    expect(screen.getByLabelText('Title')).toHaveValue('Server title');
    expect(screen.getByLabelText('Note content')).toHaveValue('<p>Server body</p>');
    expect(screen.queryByTestId('draft-banner')).not.toBeInTheDocument();
    expect(readDraft(7)).toBeNull();
  });

  it('ignores a draft that matches the server copy and clears it', async () => {
    getNote.mockResolvedValue({ id: 7, title: 'Same', content: '<p>Same body</p>' });
    writeDraft(7, { title: 'Same', content: '<p>Same body</p>', folder: '' });

    renderEditor('/notes/7');
    expect(await screen.findByLabelText('Title')).toHaveValue('Same');
    expect(screen.queryByTestId('draft-banner')).not.toBeInTheDocument();
    expect(readDraft(7)).toBeNull();
  });

  it('writes a local draft while typing and clears it after a successful save', async () => {
    createNote.mockResolvedValue({ id: 9, title: 'Fresh', content: '<p>Hello</p>' });
    renderEditor('/notes/new');
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Fresh' } });
    fireEvent.change(screen.getByLabelText('Note content'), { target: { value: '<p>Hello</p>' } });

    await waitFor(
      () => {
        expect(readDraft(null)).toMatchObject({ title: 'Fresh', content: '<p>Hello</p>' });
      },
      { timeout: 2000 },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
    expect(createNote).toHaveBeenCalledWith({ title: 'Fresh', content: '<p>Hello</p>', folder: '' });
    expect(readDraft(null)).toBeNull();
  });

  it('updates an existing note and clears the local draft', async () => {
    getNote.mockResolvedValue({ id: 7, title: 'Existing', content: '<p>Old</p>' });
    updateNote.mockResolvedValue({ id: 7, title: 'Renamed', content: '<p>New body</p>' });
    renderEditor('/notes/7');
    const titleInput = await screen.findByLabelText('Title');
    fireEvent.change(titleInput, { target: { value: 'Renamed' } });
    fireEvent.change(screen.getByLabelText('Note content'), { target: { value: '<p>New body</p>' } });

    await waitFor(
      () => {
        expect(readDraft(7)).toMatchObject({ title: 'Renamed', content: '<p>New body</p>' });
      },
      { timeout: 2000 },
    );

    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
    expect(updateNote).toHaveBeenCalledWith(7, {
      title: 'Renamed',
      content: '<p>New body</p>',
      folder: '',
    });
    expect(readDraft(7)).toBeNull();
    clearDraft(7);
  });
});
