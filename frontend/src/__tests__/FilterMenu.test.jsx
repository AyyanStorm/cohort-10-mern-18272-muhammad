import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import FilterMenu from '../components/FilterMenu.jsx';

function setup(overrides = {}) {
  const handlers = {
    onSortChange: jest.fn(),
    onFromChange: jest.fn(),
    onToChange: jest.fn(),
  };
  const props = {
    sort: 'newest',
    from: '',
    to: '',
    ...handlers,
    ...overrides,
  };

  const result = render(<FilterMenu {...props} />);
  return { ...handlers, ...result };
}

describe('FilterMenu', () => {
  it('opens the popover from the icon with sort, from and to controls', async () => {
    setup();
    const user = userEvent.setup();

    expect(screen.queryByLabelText('Sort')).not.toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: 'Filters and sort' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await user.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog', { name: 'Filters and sort' })).toBeInTheDocument();
    expect(screen.getByLabelText('Sort')).toBeInTheDocument();
    expect(screen.getByLabelText('From')).toBeInTheDocument();
    expect(screen.getByLabelText('To')).toBeInTheDocument();
  });

  it('reports sort and date changes', async () => {
    const { onSortChange, onFromChange, onToChange } = setup();
    const user = userEvent.setup();

    await user.click(screen.getByRole('button', { name: 'Filters and sort' }));
    await user.selectOptions(screen.getByLabelText('Sort'), 'title');
    await user.type(screen.getByLabelText('From'), '2026-01-01');
    await user.type(screen.getByLabelText('To'), '2026-02-01');

    expect(onSortChange).toHaveBeenCalledWith('title');
    expect(onFromChange).toHaveBeenCalled();
    expect(onToChange).toHaveBeenCalled();
  });

  it('shows an active count badge and clears sort, from and to together', async () => {
    const { onSortChange, onFromChange, onToChange } = setup({
      sort: 'title',
      from: '2026-01-01',
      to: '2026-02-01',
    });
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Filters and sort' });

    expect(trigger.querySelector('.filter-menu__badge')).toHaveTextContent('3');

    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));

    expect(onSortChange).toHaveBeenCalledWith('newest');
    expect(onFromChange).toHaveBeenCalledWith('');
    expect(onToChange).toHaveBeenCalledWith('');
  });

  it('closes on Escape, the close button and an outside click', async () => {
    setup();
    const user = userEvent.setup();
    const trigger = screen.getByRole('button', { name: 'Filters and sort' });

    await user.click(trigger);
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Filters and sort' })).not.toBeInTheDocument(),
    );
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    await user.click(screen.getByRole('button', { name: 'Close filters' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
