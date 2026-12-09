import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { loginRequest, signupRequest } from '../api/auth.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import Signup from '../pages/Signup.jsx';

jest.mock('../api/auth.js', () => ({
  loginRequest: jest.fn(),
  signupRequest: jest.fn(),
  logoutRequest: jest.fn(),
}));
jest.mock('../api/users.js', () => ({ fetchMe: jest.fn() }));

function renderSignup() {
  return render(
    <MemoryRouter initialEntries={['/signup']}>
      <AuthProvider>
        <Routes>
          <Route path="/signup" element={<Signup />} />
          <Route path="/" element={<div>Dashboard page</div>} />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

async function fillForm({ password = 'password123', confirmPassword = 'password123' } = {}) {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Name'), 'Ada Lovelace');
  await user.type(screen.getByLabelText('Email'), 'ada@example.com');
  await user.type(screen.getByLabelText('Password'), password);
  await user.type(screen.getByLabelText('Confirm password'), confirmPassword);
  await user.click(screen.getByRole('button', { name: 'Sign up' }));
}

describe('Signup page', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
  });

  it('creates the account and lands on the dashboard', async () => {
    signupRequest.mockResolvedValue({ user: { id: 5, email: 'ada@example.com' } });
    loginRequest.mockResolvedValue({
      token: 'token-5',
      user: { id: 5, email: 'ada@example.com', name: 'Ada Lovelace' },
    });

    renderSignup();
    await fillForm();

    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
    expect(signupRequest).toHaveBeenCalledWith({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'password123',
    });
  });

  it('rejects mismatched passwords before calling the API', async () => {
    renderSignup();
    await fillForm({ confirmPassword: 'different-password' });

    expect(await screen.findByRole('alert')).toHaveTextContent('Passwords do not match');
    expect(signupRequest).not.toHaveBeenCalled();
  });

  it('rejects short passwords', async () => {
    renderSignup();
    await fillForm({ password: 'short', confirmPassword: 'short' });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Password must be at least 8 characters',
    );
  });

  it('shows the API error when signup fails', async () => {
    signupRequest.mockRejectedValue({
      response: { data: { error: { message: 'Email is already registered' } } },
    });

    renderSignup();
    await fillForm();

    expect(await screen.findByRole('alert')).toHaveTextContent('Email is already registered');
  });
});
