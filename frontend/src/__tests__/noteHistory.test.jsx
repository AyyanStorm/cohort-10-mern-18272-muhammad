import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import toast from 'react-hot-toast';

import NoteHistoryDialog from '../components/NoteHistoryDialog.jsx';
import { listNoteVersions, restoreNoteVersion } from '../api/notes.js';
import {
  buildNoteHtml,
  buildNoteMarkdown,
  buildNoteText,
  printNote,
  safeFilename,
  downloadTextFile,
} from '../utils/noteExport.js';

jest.mock('../api/notes.js', () => ({
  listNoteVersions: jest.fn(),
  restoreNoteVersion: jest.fn(),
  listNoteAttachments: jest.fn().mockResolvedValue([]),
  uploadNoteFile: jest.fn(),
  deleteNoteAttachment: jest.fn(),
}));

jest.mock('react-hot-toast', () => {
  const fn = jest.fn();
  fn.success = jest.fn();
  fn.error = jest.fn();
  return { __esModule: true, default: fn };
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('note export helpers', () => {
  const note = {
    title: 'Launch: plan?',
    content: '<h2>Goals</h2><p>Ship <strong>fast</strong></p>',
  };

  it('sanitizes filenames and builds Markdown/HTML/plain text', () => {
    expect(safeFilename('a/b:c*?"<>|')).toBe('a-b-c');
    expect(safeFilename('   ')).toBe('note');
    const md = buildNoteMarkdown(note);
    expect(md).toMatch(/^# Launch: plan\?/);
    expect(md).toContain('## Goals');
    expect(md).toContain('**fast**');
    const html = buildNoteHtml(note);
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('<title>Launch: plan?</title>');
    expect(html).toContain('<h2>Goals</h2>');
    const text = buildNoteText(note);
    expect(text).toContain('Launch: plan?');
    expect(text).toContain('Goals');
    expect(text).not.toContain('<h2>');
  });

  it('downloads files with a temporary object URL and prints via iframe', () => {
    const createObjectURL = jest.fn(() => 'blob:mock');
    const revokeObjectURL = jest.fn();
    global.URL.createObjectURL = createObjectURL;
    global.URL.revokeObjectURL = revokeObjectURL;
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    downloadTextFile('note.md', '# Hi', 'text/markdown');
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();

    printNote(note);
    const frame = document.querySelector('iframe[aria-hidden="true"]');
    expect(frame).not.toBeNull();
    expect(frame.getAttribute('srcdoc')).toContain('<h2>Goals</h2>');
    frame.remove();

    click.mockRestore();
  });
});

describe('NoteHistoryDialog', () => {
  it('lists versions and restores the selected one', async () => {
    listNoteVersions.mockResolvedValue([
      {
        id: 11,
        title: 'Earlier title',
        content: '<p>Earlier body</p>',
        createdAt: '2026-12-19T10:00:00.000Z',
      },
    ]);
    restoreNoteVersion.mockResolvedValue({ id: 5, title: 'Earlier title', content: '<p>Earlier body</p>' });
    const onClose = jest.fn();
    const onRestored = jest.fn();

    render(
      <NoteHistoryDialog open noteId={5} onClose={onClose} onRestored={onRestored} />,
    );

    expect(await screen.findByText('Earlier title')).toBeInTheDocument();
    expect(screen.getByText('Earlier body')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));

    await waitFor(() => expect(restoreNoteVersion).toHaveBeenCalledWith(5, 11));
    expect(toast.success).toHaveBeenCalledWith('Version restored');
    expect(onRestored).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it('shows empty state when no versions exist', async () => {
    listNoteVersions.mockResolvedValue([]);
    render(<NoteHistoryDialog open noteId={5} onClose={jest.fn()} />);
    expect(await screen.findByText(/No earlier versions yet/i)).toBeInTheDocument();
  });
});
