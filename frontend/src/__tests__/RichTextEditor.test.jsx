import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import RichTextEditor from '../components/RichTextEditor.jsx';

describe('RichTextEditor', () => {
  it('renders the formatting toolbar and the editable area', () => {
    render(<RichTextEditor initialContent="<p>Body</p>" onChange={jest.fn()} />);

    expect(screen.getByRole('toolbar')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bold' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Italic' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Underline' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bullets' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Numbers' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'H2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'H3' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Link' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Redo' })).toBeInTheDocument();
    expect(screen.getByRole('textbox')).toBeInTheDocument();
    expect(screen.getByText('Body')).toBeInTheDocument();
  });

  it('does not run formatting commands without an editor', async () => {
    const user = userEvent.setup();
    render(<RichTextEditor initialContent="" onChange={jest.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Bold' }));
    expect(screen.getByRole('textbox')).toBeInTheDocument();
  });
});
