import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import SearchBar from '../components/SearchBar.jsx';

function setup(overrides = {}) {
  const handlers = {
    onSearchChange: jest.fn(),
    onSortChange: jest.fn(),
    onFromChange: jest.fn(),
    onToChange: jest.fn(),
  };
  const props = {
    search: '',
    sort: 'newest',
    from: '',
    to: '',
    ...handlers,
    ...overrides,
  };

  render(<SearchBar {...props} />);
  return handlers;
}

describe('SearchBar', () => {
  it('renders the filter controls but no search input', () => {
    setup();

    expect(screen.queryByLabelText('Search notes')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Sort')).toBeInTheDocument();
    expect(screen.getByLabelText('From')).toBeInTheDocument();
    expect(screen.getByLabelText('To')).toBeInTheDocument();
  });

  it('reports sort and date changes', async () => {
    const { onSortChange, onFromChange, onToChange } = setup();
    const user = userEvent.setup();

    await user.selectOptions(screen.getByLabelText('Sort'), 'title');
    await user.type(screen.getByLabelText('From'), '2026-01-01');
    await user.type(screen.getByLabelText('To'), '2026-02-01');

    expect(onSortChange).toHaveBeenCalledWith('title');
    expect(onFromChange).toHaveBeenCalled();
    expect(onToChange).toHaveBeenCalled();
  });

  it('clears search and filters together', async () => {
    const { onSearchChange, onSortChange, onFromChange, onToChange } = setup({
      search: 'weekend',
      sort: 'title',
      from: '2026-01-01',
      to: '2026-02-01',
    });
    const user = userEvent.setup();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /clear search and filters/i })).toBeInTheDocument(),
    );
    await user.click(screen.getByRole('button', { name: /clear search and filters/i }));

    expect(onSearchChange).toHaveBeenCalledWith('');
    expect(onSortChange).toHaveBeenCalledWith('newest');
    expect(onFromChange).toHaveBeenCalledWith('');
    expect(onToChange).toHaveBeenCalledWith('');
  });
});
