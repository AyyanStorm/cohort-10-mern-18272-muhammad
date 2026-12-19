import { render, screen, fireEvent } from '@testing-library/react';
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
    expect(screen.getByRole('button', { name: 'H1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Strike' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Quote' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Code block' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Markdown' })).toBeInTheDocument();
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

  it('switches to Markdown mode and converts edits back to rich text HTML', async () => {
    const onChange = jest.fn();
    render(
      <RichTextEditor
        initialContent="<h1>Plan</h1><p>Hello <strong>world</strong></p>"
        onChange={onChange}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Markdown' }));
    const markdown = screen.getByLabelText('Markdown content');
    expect(markdown.value).toContain('# Plan');
    expect(markdown.value).toContain('Hello **world**');

    fireEvent.change(markdown, { target: { value: '# New plan\n\n- **first** item' } });
    expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('<h1>New plan</h1>'));
    expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('<strong>first</strong>'));

    fireEvent.click(screen.getByRole('button', { name: 'Rich text' }));
    expect(screen.queryByLabelText('Markdown content')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox')).toHaveTextContent('New plan');
    expect(screen.getByRole('textbox')).toHaveTextContent('first item');
  });
});
