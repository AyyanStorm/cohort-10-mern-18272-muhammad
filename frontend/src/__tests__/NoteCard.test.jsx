import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NoteCard from '../components/NoteCard.jsx';

const NOTE = {
  id: 3,
  title: 'Meeting notes',
  content: '<p>Discussed roadmap</p><ul><li>Phase 5</li></ul>',
  updated_at: '2026-02-01T09:30:00.000Z',
};

describe('NoteCard', () => {
  it('renders the title, plain-text preview and date', () => {
    render(<NoteCard note={NOTE} onOpen={jest.fn()} onDelete={jest.fn()} />);

    expect(screen.getByRole('heading', { name: 'Meeting notes' })).toBeInTheDocument();
    expect(screen.getByText('Discussed roadmap Phase 5')).toBeInTheDocument();
    expect(screen.getByText(/Feb 1, 2026/)).toBeInTheDocument();
  });

  it('falls back when the note has no content', () => {
    render(<NoteCard note={{ ...NOTE, content: '' }} onOpen={jest.fn()} onDelete={jest.fn()} />);

    expect(screen.getByText('No content yet')).toBeInTheDocument();
  });

  it('opens and deletes through its callbacks', async () => {
    const onOpen = jest.fn();
    const onDelete = jest.fn();
    const user = userEvent.setup();

    render(<NoteCard note={NOTE} onOpen={onOpen} onDelete={onDelete} />);

    await user.click(screen.getByRole('button', { name: 'Open Meeting notes' }));
    await user.click(screen.getByRole('button', { name: 'Delete Meeting notes' }));

    expect(onOpen).toHaveBeenCalledWith(3);
    expect(onDelete).toHaveBeenCalledWith(NOTE);
  });
});
