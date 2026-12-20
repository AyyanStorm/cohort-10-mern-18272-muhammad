import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import NoteEditor from '../pages/NoteEditor.jsx';
import { exportNoteDocx, getNote, lockNote, unlockNote } from '../api/notes.js';
import { createTemplate, deleteTemplate, listTemplates } from '../api/templates.js';

jest.mock('../api/notes.js', () => ({
  createNote: jest.fn(),
  getNote: jest.fn(),
  updateNote: jest.fn(),
  acceptAiSuggestions: jest.fn(),
  dismissAiSuggestions: jest.fn(),
  refreshAiSuggestions: jest.fn(),
  lockNote: jest.fn(),
  unlockNote: jest.fn(),
  exportNoteDocx: jest.fn(),
  listNoteAttachments: jest.fn().mockResolvedValue([]),
  uploadNoteFile: jest.fn(),
  deleteNoteAttachment: jest.fn(),
}));

jest.mock('../api/templates.js', () => ({
  listTemplates: jest.fn(),
  createTemplate: jest.fn(),
  updateTemplate: jest.fn(),
  deleteTemplate: jest.fn(),
}));

jest.mock('../api/tags.js', () => ({
  listTags: jest.fn().mockResolvedValue({ tags: [] }),
  attachTagToNote: jest.fn(),
  detachTagFromNote: jest.fn(),
}));

jest.mock('../api/categories.js', () => ({
  listCategories: jest.fn().mockResolvedValue([]),
  createCategory: jest.fn(),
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

describe('NoteEditor templates, note lock and DOCX export', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('shows the lock screen for a locked note and unlocks it with the password', async () => {
    getNote.mockResolvedValue({ id: 9, title: 'Secret', content: '', locked: true });
    unlockNote.mockResolvedValue({
      id: 9,
      title: 'Secret',
      content: '<p>Body</p>',
      locked: false,
    });

    renderEditor('/notes/9');
    expect(await screen.findByRole('heading', { name: 'This note is locked' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Title')).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Note password'), 'open-sesame');
    await user.click(screen.getByRole('button', { name: 'Unlock note' }));

    await waitFor(() => expect(unlockNote).toHaveBeenCalledWith(9, 'open-sesame'));
    expect(await screen.findByLabelText('Title')).toHaveValue('Secret');
    expect(screen.getByLabelText('Note content')).toHaveValue('<p>Body</p>');
  });

  it('shows an error when the unlock password is wrong', async () => {
    getNote.mockResolvedValue({ id: 9, title: 'Secret', content: '', locked: true });
    unlockNote.mockRejectedValue({ message: 'Incorrect note password' });

    renderEditor('/notes/9');
    await screen.findByRole('heading', { name: 'This note is locked' });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Note password'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Unlock note' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Incorrect note password');
  });

  it('locks an unlocked note from the header dialog', async () => {
    getNote.mockResolvedValue({ id: 9, title: 'Secret', content: '<p>Body</p>', locked: false });
    lockNote.mockResolvedValue({ id: 9, title: 'Secret', content: '', locked: true, updated_at: null });

    renderEditor('/notes/9');
    await screen.findByLabelText('Title');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Lock note' }));
    await user.type(screen.getByLabelText('Note password'), 'open-sesame');
    await user.type(screen.getByLabelText('Confirm password'), 'open-sesame');
    await user.click(screen.getAllByRole('button', { name: 'Lock note' })[1]);

    await waitFor(() => expect(lockNote).toHaveBeenCalledWith(9, 'open-sesame'));
    expect(await screen.findByRole('heading', { name: 'This note is locked' })).toBeInTheDocument();
  });

  it('applies a built-in template to a new note and opens content', async () => {
    listTemplates.mockResolvedValue([{ id: 5, name: 'Client kickoff', title: 'Kickoff', content: '<p>Agenda</p>' }]);

    renderEditor('/notes/new');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Templates/ }));
    expect(await screen.findByRole('heading', { name: /Start from a template/ })).toBeInTheDocument();
    expect(await screen.findByText('Client kickoff')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Meeting notes/ }));

    expect(screen.getByLabelText('Title')).toHaveValue('Meeting notes');
    expect(screen.getByLabelText('Note content').value).toContain('Attendees');
  });

  it('deletes a custom template from the picker', async () => {
    listTemplates.mockResolvedValue([{ id: 5, name: 'Client kickoff', title: 'Kickoff', content: '<p>Agenda</p>' }]);
    deleteTemplate.mockResolvedValue(undefined);

    renderEditor('/notes/new');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: /Templates/ }));
    await screen.findByText('Client kickoff');
    await user.click(screen.getByRole('button', { name: 'Delete template Client kickoff' }));

    await waitFor(() => expect(deleteTemplate).toHaveBeenCalledWith(5));
    expect(screen.queryByText('Client kickoff')).not.toBeInTheDocument();
  });

  it('saves the current note as a template', async () => {
    getNote.mockResolvedValue({ id: 9, title: 'Original', content: '<p>Body</p>', locked: false });
    createTemplate.mockResolvedValue({ id: 11, name: 'My layout' });

    renderEditor('/notes/9');
    await screen.findByLabelText('Title');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Save as template' }));
    const nameInput = screen.getByLabelText('Template name');
    await user.clear(nameInput);
    await user.type(nameInput, 'My layout');
    await user.click(screen.getByRole('button', { name: 'Save template' }));

    await waitFor(() =>
      expect(createTemplate).toHaveBeenCalledWith({
        name: 'My layout',
        title: 'Original',
        content: '<p>Body</p>',
      }),
    );
  });

  it('exports a saved note as DOCX', async () => {
    getNote.mockResolvedValue({ id: 9, title: 'Secret', content: '<p>Body</p>', locked: false });
    exportNoteDocx.mockResolvedValue({ blob: new Blob(['docx']), filename: 'Secret.docx' });
    const createUrl = jest.fn(() => 'blob:docx');
    const revokeUrl = jest.fn();
    global.URL.createObjectURL = createUrl;
    global.URL.revokeObjectURL = revokeUrl;
    const clickSpy = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    renderEditor('/notes/9');
    await screen.findByLabelText('Title');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Export note' }));
    await user.click(screen.getByRole('button', { name: /Word document/ }));

    await waitFor(() => expect(exportNoteDocx).toHaveBeenCalledWith(9));
    expect(createUrl).toHaveBeenCalled();
    clickSpy.mockRestore();
  });
});
