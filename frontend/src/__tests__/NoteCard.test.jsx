import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NoteCard, { NOTE_LONG_PRESS_MS } from '../components/NoteCard.jsx';

// jsdom has no PointerEvent; use MouseEvent as a base so clientX/clientY and
// button behave like a browser pointer event.
if (!window.PointerEvent) {
  window.PointerEvent = class PointerEvent extends MouseEvent {
    constructor(type, params = {}) {
      super(type, params);
      this.pointerId = params.pointerId;
      this.pointerType = params.pointerType;
      this.isPrimary = params.isPrimary;
    }
  };
}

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
    expect(onOpen).toHaveBeenCalledWith(3);

    await user.click(screen.getByRole('button', { name: 'Actions for Meeting notes' }));
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(onDelete).toHaveBeenCalledWith(NOTE);
  });

  it('shows category, pin, favorite, tags and note action menu items', async () => {
    const user = userEvent.setup();
    const onTogglePin = jest.fn();
    const onToggleFavorite = jest.fn();
    const onArchive = jest.fn();
    const richNote = {
      ...NOTE,
      pinned: true,
      favorite: true,
      category: 'Work',
      tags: [
        { id: 1, name: 'roadmap' },
        { id: 2, name: 'team' },
        { id: 3, name: 'planning' },
      ],
    };
    render(
      <NoteCard
        note={richNote}
        onOpen={jest.fn()}
        onTogglePin={onTogglePin}
        onToggleFavorite={onToggleFavorite}
        onArchive={onArchive}
        onDelete={jest.fn()}
      />,
    );

    expect(screen.getByText('Work')).toBeInTheDocument();
    expect(screen.getByText('roadmap')).toBeInTheDocument();
    expect(screen.getByText('team')).toBeInTheDocument();
    expect(screen.getByText('+1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Actions for Meeting notes' }));
    expect(screen.getByRole('menuitem', { name: 'Open / Edit' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Unpin' }));
    expect(onTogglePin).toHaveBeenCalledWith(richNote);

    await user.click(screen.getByRole('button', { name: 'Actions for Meeting notes' }));
    await user.click(screen.getByRole('menuitem', { name: 'Remove from Favorites' }));
    expect(onToggleFavorite).toHaveBeenCalledWith(richNote);

    await user.click(screen.getByRole('button', { name: 'Actions for Meeting notes' }));
    await user.click(screen.getByRole('menuitem', { name: 'Archive' }));
    expect(onArchive).toHaveBeenCalledWith(richNote);
  });

  it('shows restore and permanent delete for trashed notes', async () => {
    const user = userEvent.setup();
    const trashed = { ...NOTE, deleted_at: '2026-02-02T09:00:00.000Z' };
    render(
      <NoteCard
        note={trashed}
        onRestore={jest.fn()}
        onPermanentDelete={jest.fn()}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Open Meeting notes' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Actions for Meeting notes' }));
    expect(screen.getByRole('menuitem', { name: 'Restore' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete permanently' })).toBeInTheDocument();
  });

  it('opens the preview after a long press and swallows the click on release', () => {
    jest.useFakeTimers();
    try {
      const onOpen = jest.fn();
      const onPreview = jest.fn();
      render(<NoteCard note={NOTE} onOpen={onOpen} onPreview={onPreview} onDelete={jest.fn()} />);
      const body = screen.getByRole('button', { name: 'Open Meeting notes' });

      fireEvent.pointerDown(body, {
        pointerType: 'touch',
        pointerId: 1,
        button: 0,
        isPrimary: true,
        clientX: 30,
        clientY: 30,
      });
      act(() => {
        jest.advanceTimersByTime(NOTE_LONG_PRESS_MS);
      });

      expect(onPreview).toHaveBeenCalledWith(NOTE, { pointerId: 1 });
      expect(onOpen).not.toHaveBeenCalled();

      fireEvent.pointerUp(body, { pointerType: 'touch', pointerId: 1, clientX: 30, clientY: 30 });
      fireEvent.click(body);

      expect(onPreview).toHaveBeenCalledTimes(1);
      expect(onOpen).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not preview on a short press and still opens the note on click', () => {
    jest.useFakeTimers();
    try {
      const onOpen = jest.fn();
      const onPreview = jest.fn();
      render(<NoteCard note={NOTE} onOpen={onOpen} onPreview={onPreview} onDelete={jest.fn()} />);
      const body = screen.getByRole('button', { name: 'Open Meeting notes' });

      fireEvent.pointerDown(body, {
        pointerType: 'touch',
        pointerId: 1,
        button: 0,
        isPrimary: true,
        clientX: 30,
        clientY: 30,
      });
      act(() => {
        jest.advanceTimersByTime(NOTE_LONG_PRESS_MS - 150);
      });
      fireEvent.pointerUp(body, { pointerType: 'touch', pointerId: 1, clientX: 30, clientY: 30 });
      fireEvent.click(body);

      expect(onPreview).not.toHaveBeenCalled();
      expect(onOpen).toHaveBeenCalledWith(3);
    } finally {
      jest.useRealTimers();
    }
  });

  it('cancels the long press when the finger moves to scroll', () => {
    jest.useFakeTimers();
    try {
      const onPreview = jest.fn();
      render(<NoteCard note={NOTE} onOpen={jest.fn()} onPreview={onPreview} onDelete={jest.fn()} />);
      const body = screen.getByRole('button', { name: 'Open Meeting notes' });

      fireEvent.pointerDown(body, {
        pointerType: 'touch',
        pointerId: 1,
        button: 0,
        isPrimary: true,
        clientX: 30,
        clientY: 30,
      });
      fireEvent.pointerMove(body, { pointerType: 'touch', pointerId: 1, clientX: 30, clientY: 60 });
      act(() => {
        jest.advanceTimersByTime(NOTE_LONG_PRESS_MS + 100);
      });

      expect(onPreview).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});
