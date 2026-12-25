import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

import Sidebar from '../components/Sidebar.jsx';
import { useEscapeClose } from '../utils/useEscapeClose.js';

function Harness({ onEscape, enabled = true }) {
  useEscapeClose(enabled, onEscape);
  return <div>Overlay</div>;
}

test('useEscapeClose calls the handler on Escape only while enabled', async () => {
  const user = userEvent.setup();
  const onEscape = jest.fn();
  const { rerender, unmount } = render(<Harness onEscape={onEscape} enabled={false} />);
  await user.keyboard('{Escape}');
  expect(onEscape).not.toHaveBeenCalled();

  rerender(<Harness onEscape={onEscape} enabled />);
  await user.keyboard('{Escape}');
  expect(onEscape).toHaveBeenCalledTimes(1);

  unmount();
  await user.keyboard('{Escape}');
  expect(onEscape).toHaveBeenCalledTimes(1);
});

test('the mobile sidebar drawer closes on Escape when open', async () => {
  const user = userEvent.setup();
  const onClose = jest.fn();

  function SidebarHarness() {
    const [open, setOpen] = useState(true);
    return (
      <Sidebar
        open={open}
        onClose={() => {
          onClose();
          setOpen(false);
        }}
        section="all"
        categories={[]}
        tags={[]}
        activeCategoryId={null}
        activeTagId={null}
        onSelectSection={jest.fn()}
        onSelectCategory={jest.fn()}
        onSelectTag={jest.fn()}
        onManageCategories={jest.fn()}
        onManageTags={jest.fn()}
        onOpenShortcuts={jest.fn()}
      />
    );
  }

  const { container } = render(<SidebarHarness />);
  expect(container.querySelector('.sidebar--open')).toBeTruthy();
  await user.keyboard('{Escape}');
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(container.querySelector('.sidebar--open')).toBeNull();
});
