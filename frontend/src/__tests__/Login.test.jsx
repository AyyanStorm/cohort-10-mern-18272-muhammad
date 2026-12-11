import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { loginRequest } from '../api/auth.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import Login from '../pages/Login.jsx';

jest.mock('../api/auth.js', () => ({
  loginRequest: jest.fn(),
  signupRequest: jest.fn(),
  logoutRequest: jest.fn(),
}));
jest.mock('../api/users.js', () => ({ fetchMe: jest.fn() }));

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

async function submitCredentials() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), 'ada@example.com');
  await user.type(screen.getByLabelText('Password'), 'password123');
  await user.click(screen.getByRole('button', { name: 'Log in' }));
  return user;
}

describe('Login page', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
  });

  it('renders the form', () => {
    renderLogin();

    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
  });

  it('navigates to the dashboard after a successful login', async () => {
    loginRequest.mockResolvedValue({
      token: 'jwt-token',
      user: { id: 1, email: 'ada@example.com', name: 'Ada' },
    });

    renderLogin();
    await submitCredentials();

    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
    expect(loginRequest).toHaveBeenCalledWith({
      email: 'ada@example.com',
      password: 'password123',
    });
  });

  it('shows the API error message', async () => {
    loginRequest.mockRejectedValue({
      response: { data: { error: { message: 'Invalid email or password' } } },
    });

    renderLogin();
    await submitCredentials();

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid email or password');
  });
});
