import { render, screen } from '@testing-library/react';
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
  it('renders every control', () => {
    setup();

    expect(screen.getByLabelText('Search notes')).toBeInTheDocument();
    expect(screen.getByLabelText('Sort')).toBeInTheDocument();
    expect(screen.getByLabelText('From')).toBeInTheDocument();
    expect(screen.getByLabelText('To')).toBeInTheDocument();
  });

  it('reports search input changes', async () => {
    const { onSearchChange } = setup();
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Search notes'), 'r');

    expect(onSearchChange).toHaveBeenCalledWith('r');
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
});
