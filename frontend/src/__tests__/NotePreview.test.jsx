import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import NotePreview from '../components/NotePreview.jsx';

const NOTE = {
  id: 7,
  title: 'Launch checklist',
  content: [
    '<h2>Before launch</h2>',
    '<p>Check the <a href="https://example.com/docs">release docs</a> and the <strong>preview</strong>.</p>',
    '<ul><li>Lighthouse pass</li><li>Backup done</li></ul>',
    '<blockquote>Ship it carefully.</blockquote>',
    '<script>window.__xss = true</script>',
    '<img src="https://evil.example/pixel.png" alt="tracker" onerror="alert(1)">',
    '<img src="/api/attachments/7" alt="Diagram" onerror="alert(2)">',
  ].join(''),
  updated_at: '2026-02-01T09:30:00.000Z',
  folder: 'Projects',
  tags: [{ id: 2, name: 'work' }],
};

function renderPreview(props = {}) {
  const onClose = props.onClose ?? jest.fn();
  const utils = render(
    <MemoryRouter>
      <NotePreview note={NOTE} open onClose={onClose} {...props} />
    </MemoryRouter>,
  );
  return { ...utils, onClose };
}

describe('NotePreview', () => {
  it('shows the full note content, metadata and a blurred dialog backdrop', () => {
    renderPreview();

    const dialog = screen.getByRole('dialog', { name: 'Launch checklist' });
    expect(dialog).toHaveClass('note-preview-dialog');
    expect(document.querySelector('.modal-backdrop--blur')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Before launch' })).toBeInTheDocument();
    expect(dialog).toHaveTextContent('Check the release docs and the preview.');
    expect(screen.getByText('release docs')).toBeInTheDocument();
    expect(screen.getByText('Lighthouse pass')).toBeInTheDocument();
    expect(screen.getByText('Ship it carefully.')).toBeInTheDocument();
    expect(screen.getByText('work')).toBeInTheDocument();
    expect(screen.getByText('Projects')).toBeInTheDocument();
    expect(screen.getByText(/Feb 1, 2026/)).toBeInTheDocument();
    expect(screen.getByText('Preview')).toBeInTheDocument();
  });

  it('sanitizes unsafe markup and only keeps our own attachment images', () => {
    renderPreview();
    const dialog = screen.getByRole('dialog');

    expect(dialog.querySelector('script')).toBeNull();
    expect(dialog.querySelector('iframe')).toBeNull();
    expect(dialog.querySelector('img[src="https://evil.example/pixel.png"]')).toBeNull();
    const image = dialog.querySelector('img[src="/api/attachments/7"]');
    expect(image).toBeInTheDocument();
    expect(image).toHaveAttribute('alt', 'Diagram');
    expect(image).not.toHaveAttribute('onerror');
    // Links inside content are flattened, so the only link is the whole preview.
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(dialog.querySelector('.note-preview__link')).toHaveTextContent('release docs');
  });

  it('opens the note when the preview content is clicked', async () => {
    const user = userEvent.setup();
    const { onClose } = renderPreview();

    const link = screen.getByRole('link');
    expect(link).toHaveAttribute('href', '/notes/7');
    expect(within(link).getByRole('heading', { name: 'Launch checklist' })).toBeInTheDocument();

    await user.click(screen.getByText('Lighthouse pass'));
    expect(onClose).toHaveBeenCalled();
  });

  it('closes with the close button and Escape', async () => {
    const user = userEvent.setup();
    const { onClose } = renderPreview();

    await user.click(screen.getByRole('button', { name: 'Close preview' }));
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('closes only when the background itself is pressed, not the dialog body', () => {
    const { onClose } = renderPreview();
    const backdrop = document.querySelector('.modal-backdrop');
    const dialog = screen.getByRole('dialog');

    fireEvent.pointerDown(dialog);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.pointerDown(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows an empty state for a note without content', () => {
    renderPreview({ note: { ...NOTE, content: '' } });

    expect(screen.getByText('This note is empty.')).toBeInTheDocument();
  });
});
