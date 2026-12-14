import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

import { resetPasswordRequest } from '../api/auth.js';
import ResetPassword from '../pages/ResetPassword.jsx';

jest.mock('../api/auth.js', () => ({
  resetPasswordRequest: jest.fn(),
}));

const TOKEN = 'a'.repeat(64);

function LoginEcho() {
  const location = useLocation();
  return (
    <div>
      <h1>Login page</h1>
      <p>{location.state?.notice}</p>
    </div>
  );
}

function renderPage(url = `/reset?token=${TOKEN}`) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/reset" element={<ResetPassword />} />
        <Route path="/login" element={<LoginEcho />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Reset password page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetPasswordRequest.mockResolvedValue({ message: 'Password updated.' });
  });

  it('explains when the page is opened without a token', () => {
    renderPage('/reset');

    expect(screen.getByRole('heading', { name: 'Reset link missing' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute(
      'href',
      '/forgot',
    );
  });

  it('refuses mismatched passwords without calling the API', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('New password'), 'password123');
    await user.type(screen.getByLabelText('Confirm new password'), 'password124');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('do not match');
    expect(resetPasswordRequest).not.toHaveBeenCalled();
  });

  it('submits the token from the URL and redirects to login with a "Password updated" notice', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('New password'), 'password123');
    await user.type(screen.getByLabelText('Confirm new password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(resetPasswordRequest).toHaveBeenCalledWith({ token: TOKEN, password: 'password123' });
    expect(await screen.findByRole('heading', { name: 'Login page' })).toBeInTheDocument();
    expect(screen.getByText('Password updated')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Choose a new password' })).not.toBeInTheDocument();
  });

  it('shows the fixed message and a way back to /forgot for an expired or already-used link', async () => {
    const user = userEvent.setup();
    resetPasswordRequest.mockRejectedValue({
      response: {
        data: { error: { message: 'This reset link has already been used', code: 'INVALID_RESET_TOKEN' } },
      },
    });
    renderPage();

    await user.type(screen.getByLabelText('New password'), 'password123');
    await user.type(screen.getByLabelText('Confirm new password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This reset link has expired. Request a new one.',
    );
    expect(screen.getByRole('link', { name: 'Request a new one' })).toHaveAttribute(
      'href',
      '/forgot',
    );
    expect(screen.getByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
  });
});
