import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { useAuth } from '../context/AuthContext.jsx';
import Profile from '../pages/Profile.jsx';

jest.mock('../context/AuthContext.jsx', () => ({ useAuth: jest.fn() }));

const USER = {
  id: 1,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  created_at: '2026-01-02T10:00:00.000Z',
};

function renderProfile() {
  return render(
    <MemoryRouter initialEntries={['/profile']}>
      <Routes>
        <Route path="/profile" element={<Profile />} />
        <Route path="/" element={<div>Dashboard page</div>} />
        <Route path="/login" element={<div>Login page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Profile page', () => {
  it('shows the user details', () => {
    useAuth.mockReturnValue({ user: USER, logout: jest.fn() });
    renderProfile();

    expect(screen.getByText('Ada Lovelace')).toBeInTheDocument();
    expect(screen.getByText('ada@example.com')).toBeInTheDocument();
    expect(screen.getByText(/Jan 2, 2026/)).toBeInTheDocument();
  });

  it('links back to the dashboard', () => {
    useAuth.mockReturnValue({ user: USER, logout: jest.fn() });
    renderProfile();

    expect(screen.getByRole('link', { name: 'Back to notes' })).toHaveAttribute('href', '/');
  });

  it('logs out and redirects to login', async () => {
    const logout = jest.fn().mockResolvedValue(undefined);
    useAuth.mockReturnValue({ user: USER, logout });
    const user = userEvent.setup();

    renderProfile();
    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(logout).toHaveBeenCalled();
    expect(await screen.findByText('Login page')).toBeInTheDocument();
  });
});
