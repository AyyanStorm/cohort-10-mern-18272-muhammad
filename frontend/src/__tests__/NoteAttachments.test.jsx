import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NoteAttachments from '../components/NoteAttachments.jsx';
import {
  deleteNoteAttachment,
  listNoteAttachments,
  uploadNoteFile,
} from '../api/notes.js';

jest.mock('../api/notes.js', () => ({
  listNoteAttachments: jest.fn(),
  uploadNoteFile: jest.fn(),
  deleteNoteAttachment: jest.fn(),
}));

jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));

describe('NoteAttachments', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('lists, uploads and deletes files on a note', async () => {
    listNoteAttachments.mockResolvedValue([
      { id: 1, name: 'report.pdf', category: 'pdf', sizeBytes: 2048, url: '/api/attachments/1' },
    ]);
    uploadNoteFile.mockResolvedValue({
      id: 2,
      name: 'notes.txt',
      category: 'text',
      sizeBytes: 12,
      url: '/api/attachments/2',
    });
    deleteNoteAttachment.mockResolvedValue(undefined);

    render(<NoteAttachments noteId={12} />);
    expect(await screen.findByText('report.pdf')).toBeInTheDocument();
    expect(screen.getByText(/pdf · 2\.0 KB/)).toBeInTheDocument();

    const user = userEvent.setup();
    const file = new File(['hello world\n'], 'notes.txt', { type: 'text/plain' });
    await user.upload(screen.getByLabelText('Choose file to upload'), file);

    await waitFor(() => expect(uploadNoteFile).toHaveBeenCalledWith(12, file));
    expect(await screen.findByText('notes.txt')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Delete report.pdf' }));
    await waitFor(() => expect(deleteNoteAttachment).toHaveBeenCalledWith(12, 1));
    expect(screen.queryByText('report.pdf')).not.toBeInTheDocument();
  });

  it('shows an empty state when the note has no files', async () => {
    listNoteAttachments.mockResolvedValue([]);
    render(<NoteAttachments noteId={12} />);
    expect(await screen.findByText('No files attached yet.')).toBeInTheDocument();
  });
});
