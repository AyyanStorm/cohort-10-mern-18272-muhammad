import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import MobileBottomNav from '../components/MobileBottomNav.jsx';

function renderNav(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <MobileBottomNav />
      <Routes>
        <Route path="/" element={<div>Notes page</div>} />
        <Route path="/tasks" element={<div>Tasks page</div>} />
        <Route path="/projects" element={<div>Projects page</div>} />
        <Route path="/calendar" element={<div>Calendar page</div>} />
        <Route path="/automations" element={<div>Automations page</div>} />
        <Route path="/notes/:id" element={<div>Editor page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('MobileBottomNav', () => {
  it('renders the five primary mobile destinations with accessible labels', () => {
    renderNav('/');
    const nav = screen.getByRole('navigation', { name: 'Primary mobile navigation' });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Notes' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Tasks' })).toHaveAttribute('href', '/tasks');
    expect(screen.getByRole('link', { name: 'Projects' })).toHaveAttribute('href', '/projects');
    expect(screen.getByRole('link', { name: 'Calendar' })).toHaveAttribute('href', '/calendar');
    expect(screen.getByRole('button', { name: 'More destinations' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('marks the active route and updates it after navigation', async () => {
    const user = userEvent.setup();
    renderNav('/');
    expect(screen.getByRole('link', { name: 'Notes' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Tasks' })).not.toHaveAttribute('aria-current');

    await user.click(screen.getByRole('link', { name: 'Tasks' }));
    expect(await screen.findByText('Tasks page')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tasks' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Notes' })).not.toHaveAttribute('aria-current');
  });

  it('treats note editor routes as part of Notes', () => {
    renderNav('/notes/12');
    expect(screen.getByRole('link', { name: 'Notes' })).toHaveAttribute('aria-current', 'page');
  });

  it('opens the More menu, navigates to a secondary destination and closes on Escape', async () => {
    const user = userEvent.setup();
    renderNav('/tasks');
    const more = screen.getByRole('button', { name: 'More destinations' });
    expect(screen.getByRole('link', { name: 'Tasks' })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('menu', { name: 'More destinations' })).not.toBeInTheDocument();

    await user.click(more);
    expect(more).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu', { name: 'More destinations' })).toBeInTheDocument();
    expect(more).toHaveClass('mobile-bottom-nav__item--active');
    expect(screen.getByRole('menuitem', { name: 'Inbox' })).toHaveAttribute('href', '/inbox');
    expect(screen.getByRole('menuitem', { name: 'AI Studio' })).toHaveAttribute('href', '/ai');
    expect(screen.getByRole('menuitem', { name: 'Profile & settings' })).toHaveAttribute('href', '/profile');

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByRole('menu', { name: 'More destinations' })).not.toBeInTheDocument(),
    );

    await user.click(more);
    await user.click(screen.getByRole('menuitem', { name: 'Automations' }));
    expect(await screen.findByText('Automations page')).toBeInTheDocument();
    expect(screen.queryByRole('menu', { name: 'More destinations' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More destinations' })).toHaveClass('mobile-bottom-nav__item--active');
  });
});
