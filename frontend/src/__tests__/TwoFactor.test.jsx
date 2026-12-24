import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { loginRequest, verifyTwoFactorLoginRequest } from '../api/auth.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import Login from '../pages/Login.jsx';

jest.mock('../api/auth.js', () => ({
  loginRequest: jest.fn(),
  verifyTwoFactorLoginRequest: jest.fn(),
  signupRequest: jest.fn(),
  logoutRequest: jest.fn(),
}));
jest.mock('../api/users.js', () => ({ fetchMe: jest.fn(), updateMe: jest.fn() }));

function renderLogin() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<div>Dashboard page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function requestChallenge() {
  loginRequest.mockResolvedValue({
    requiresTwoFactor: true,
    challengeToken: 'challenge-token-1234567890',
  });
  const user = userEvent.setup();
  renderLogin();
  await user.type(screen.getByLabelText('Email'), 'ada@example.com');
  await user.type(screen.getByLabelText('Password'), 'password123');
  await user.click(screen.getByRole('button', { name: 'Log in' }));
  return user;
}

describe('Login two-factor challenge', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
  });

  it('asks for an authentication code after a password login and completes the session', async () => {
    verifyTwoFactorLoginRequest.mockResolvedValue({
      token: 'jwt-token',
      user: { id: 1, email: 'ada@example.com', name: 'Ada' },
    });

    const user = await requestChallenge();

    expect(await screen.findByRole('heading', { name: 'Two-factor verification' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Forgot password?' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Authentication code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify and log in' }));

    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
    expect(verifyTwoFactorLoginRequest).toHaveBeenCalledWith({
      challengeToken: 'challenge-token-1234567890',
      code: '123456',
    });
  });

  it('shows an error for a rejected code and can go back to the password form', async () => {
    verifyTwoFactorLoginRequest.mockRejectedValue({
      response: { data: { error: { message: 'That code is not valid.' } } },
    });

    const user = await requestChallenge();
    await user.type(await screen.findByLabelText('Authentication code'), '000000');
    await user.click(screen.getByRole('button', { name: 'Verify and log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('That code is not valid.');

    await user.click(screen.getByRole('button', { name: 'Back to login' }));
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
  });
});
