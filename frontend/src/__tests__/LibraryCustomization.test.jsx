import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { renameCategory } from '../api/categories.js';
import { renameTag } from '../api/tags.js';
import ManageLibraryDialog from '../components/ManageLibraryDialog.jsx';
import Sidebar from '../components/Sidebar.jsx';

jest.mock('../api/categories.js', () => ({
  createCategory: jest.fn(),
  renameCategory: jest.fn(),
  deleteCategory: jest.fn(),
}));
jest.mock('../api/tags.js', () => ({
  createTag: jest.fn(),
  renameTag: jest.fn(),
  deleteTag: jest.fn(),
}));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));

const CATEGORIES = [
  {
    id: 1,
    name: 'Work',
    parentId: null,
    noteCount: 2,
    color: '#6EA8D8',
    icon: '💼',
    pinned: false,
    favorite: false,
  },
  {
    id: 2,
    name: 'Personal',
    parentId: null,
    noteCount: 0,
    color: null,
    icon: null,
    pinned: false,
    favorite: false,
  },
];

describe('folder and tag customization UI', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('saves folder colour, icon, pin and favorite from the library manager', async () => {
    const user = userEvent.setup();
    const onChanged = jest.fn();
    renameCategory.mockResolvedValue({ id: 1, name: 'Work' });

    render(
      <ManageLibraryDialog
        open
        kind="category"
        items={CATEGORIES}
        onClose={jest.fn()}
        onChanged={onChanged}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Rename Work' }));
    await user.click(screen.getByRole('button', { name: 'Green colour for Work' }));
    await user.click(screen.getByRole('button', { name: 'Target icon for Work' }));
    await user.click(screen.getByLabelText('Pin folder'));
    await user.click(screen.getByLabelText('Favorite'));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(renameCategory).toHaveBeenCalledWith(1, 'Work', null, {
        color: '#75B798',
        icon: 'target',
        pinned: true,
        favorite: true,
      });
    });
    expect(onChanged).toHaveBeenCalled();
  });

  it('accepts a custom emoji icon and rejects plain text in the emoji field', async () => {
    const user = userEvent.setup();
    renameCategory.mockResolvedValue({ id: 2, name: 'Personal' });
    render(
      <ManageLibraryDialog
        open
        kind="category"
        items={CATEGORIES}
        onClose={jest.fn()}
        onChanged={jest.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Rename Personal' }));
    await user.type(screen.getByLabelText('Custom emoji for Personal'), 'not-an-emoji');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Choose an icon from the list or enter a single emoji',
    );
    expect(renameCategory).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Custom emoji for Personal'));
    await user.type(screen.getByLabelText('Custom emoji for Personal'), '🚀');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(renameCategory).toHaveBeenCalledWith(2, 'Personal', null, {
        color: null,
        icon: '🚀',
        pinned: false,
        favorite: false,
      });
    });
  });

  it('saves and clears a tag colour from the library manager', async () => {
    const user = userEvent.setup();
    renameTag.mockResolvedValue({ id: 5, name: 'urgent' });

    const { unmount } = render(
      <ManageLibraryDialog
        open
        kind="tag"
        items={[{ id: 5, name: 'urgent', noteCount: 1, color: '#E17A78' }]}
        onClose={jest.fn()}
        onChanged={jest.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Rename urgent' }));
    await user.click(screen.getByRole('button', { name: 'Blue colour for urgent' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(renameTag).toHaveBeenCalledWith(5, 'urgent', '#6EA8D8');
    });

    unmount();
    renameTag.mockClear();
    render(
      <ManageLibraryDialog
        open
        kind="tag"
        items={[{ id: 5, name: 'urgent', noteCount: 1, color: '#E17A78' }]}
        onClose={jest.fn()}
        onChanged={jest.fn()}
      />,
    );
    await user.click(screen.getByRole('button', { name: 'Rename urgent' }));
    await user.click(screen.getByRole('button', { name: 'No colour for urgent' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(renameTag).toHaveBeenCalledWith(5, 'urgent', null);
    });
  });

  it('shows pinned folders in quick access and colors tag icons in the sidebar', () => {
    render(
      <Sidebar
        open
        onClose={jest.fn()}
        section="all"
        categories={[
          {
            id: 10,
            name: 'Clients',
            parentId: null,
            noteCount: 1,
            color: '#6EA8D8',
            icon: '🚀',
            pinned: true,
            favorite: true,
          },
          { id: 11, name: 'Admin', parentId: null, noteCount: 0 },
        ]}
        tags={[{ id: 20, name: 'urgent', color: '#E17A78', noteCount: 1 }]}
        activeCategoryId={null}
        activeTagId={null}
        onSelectSection={jest.fn()}
        onSelectCategory={jest.fn()}
        onSelectTag={jest.fn()}
        onManageCategories={jest.fn()}
        onManageTags={jest.fn()}
        onOpenShortcuts={jest.fn()}
      />,
    );

    expect(screen.getByText('Pinned folders')).toBeInTheDocument();
    expect(screen.getAllByText('Clients').length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText('🚀').length).toBeGreaterThan(0);
    expect(screen.getAllByTitle('Pinned').length).toBeGreaterThan(0);
    const tagButton = screen.getByRole('button', { name: /urgent/ });
    expect(tagButton.querySelector('svg')).toHaveStyle({ color: 'rgb(225, 122, 120)' });
  });
});
