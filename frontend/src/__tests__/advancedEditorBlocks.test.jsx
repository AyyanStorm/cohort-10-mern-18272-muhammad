import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';

import RichTextEditor from '../components/RichTextEditor.jsx';

jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { error: jest.fn(), success: jest.fn() },
}));

describe('RichTextEditor advanced blocks', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('shows controls for tables, equations, colours, callouts and collapsibles', () => {
    render(<RichTextEditor initialContent="<p>Body</p>" onChange={jest.fn()} />);

    for (const label of [
      'Highlight',
      'Table',
      'Equation',
      'Callout',
      'Collapsible',
      'Move up',
      'Move down',
      'Clear colour',
    ]) {
      expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByLabelText('Text colour')).toBeInTheDocument();
    expect(screen.getByLabelText('Highlight colour')).toBeInTheDocument();
  });

  it('inserts a table and reveals the table controls', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<RichTextEditor initialContent="<p>Body</p>" onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Table' }));

    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('<table')));
    expect(screen.getByRole('button', { name: 'Add row' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add column' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete table' })).toBeInTheDocument();
  });

  it('inserts an equation rendered with KaTeX', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    jest.spyOn(window, 'prompt').mockReturnValue('E = mc^2');
    render(<RichTextEditor initialContent="<p>Body</p>" onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Equation' }));

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('data-equation')),
    );
    expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('data-latex="E = mc^2"'));
    expect(document.querySelector('.katex')).not.toBeNull();
    window.prompt.mockRestore();
  });

  it('wraps a paragraph in a callout and lets the kind be changed', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<RichTextEditor initialContent="<p>Careful</p>" onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Callout' }));
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('data-callout="info"')),
    );
    const select = screen.getByLabelText('Callout type');
    fireEvent.change(select, { target: { value: 'warning' } });
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('data-callout="warning"')),
    );
  });

  it('inserts a collapsible section with a title', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    jest.spyOn(window, 'prompt').mockReturnValue('More details');
    render(<RichTextEditor initialContent="<p>Body</p>" onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Collapsible' }));

    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('data-collapsible')),
    );
    expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('More details'));
    expect(screen.getByRole('button', { name: 'Rename section' })).toBeInTheDocument();
    window.prompt.mockRestore();
  });

  it('applies highlight and text colours', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<RichTextEditor initialContent="<p>Body</p>" onChange={onChange} />);

    await user.click(screen.getByRole('textbox'));
    await user.keyboard('{Control>}a{/Control}');
    await user.click(screen.getByRole('button', { name: 'Highlight' }));
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('<mark')),
    );

    fireEvent.change(screen.getByLabelText('Text colour'), { target: { value: '#E16A3A' } });
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(expect.stringContaining('rgb(225, 106, 58)')),
    );

    const clear = screen.getByRole('button', { name: 'Clear colour' });
    await user.click(clear);
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(expect.not.stringContaining('<mark')));
  });

  it('blocks Markdown mode when advanced blocks would be lost', async () => {
    const user = userEvent.setup();
    render(
      <RichTextEditor
        initialContent={'<div data-callout="info" class="callout callout--info"><p>Note</p></div>'}
        onChange={jest.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Markdown' }));

    expect(screen.queryByLabelText('Markdown content')).not.toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('Markdown mode does not support'));
  });

  it('moves the current block down and back up', async () => {
    const user = userEvent.setup();
    const onChange = jest.fn();
    render(<RichTextEditor initialContent="<p>First</p><p>Second</p>" onChange={onChange} />);

    await user.click(screen.getByRole('button', { name: 'Move down' }));
    await waitFor(() => {
      const html = onChange.mock.calls.at(-1)[0];
      expect(html.indexOf('Second')).toBeLessThan(html.indexOf('First'));
    });

    await user.click(screen.getByRole('button', { name: 'Move up' }));
    await waitFor(() => {
      const html = onChange.mock.calls.at(-1)[0];
      expect(html.indexOf('First')).toBeLessThan(html.indexOf('Second'));
    });
  });

  it('shows block handles on hover and reorders through them', async () => {
    const onChange = jest.fn();
    render(<RichTextEditor initialContent="<p>First</p><p>Second</p>" onChange={onChange} />);
    const content = document.querySelector('.rich-editor__content');
    fireEvent.mouseMove(content.children[0], { clientX: 4, clientY: 4 });

    const controls = await screen.findByLabelText('Block controls');
    expect(controls).toBeInTheDocument();
    expect(screen.getByLabelText('Drag to reorder block')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Move this block down' }));
    await waitFor(() => {
      const html = onChange.mock.calls.at(-1)[0];
      expect(html.indexOf('Second')).toBeLessThan(html.indexOf('First'));
    });
  });
});
