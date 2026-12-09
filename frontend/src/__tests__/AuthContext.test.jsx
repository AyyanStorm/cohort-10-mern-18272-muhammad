import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { loginRequest, logoutRequest, signupRequest } from '../api/auth.js';
import { fetchMe } from '../api/users.js';
import { AuthProvider, useAuth } from '../context/AuthContext.jsx';

jest.mock('../api/auth.js', () => ({
  loginRequest: jest.fn(),
  signupRequest: jest.fn(),
  logoutRequest: jest.fn(),
}));
jest.mock('../api/users.js', () => ({ fetchMe: jest.fn() }));

function Consumer() {
  const { user, loading, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="loading">{String(loading)}</span>
      <span data-testid="user">{user?.email ?? 'none'}</span>
      <button type="button" onClick={() => login({ email: 'a@b.co', password: 'password123' })}>
        login
      </button>
      <button type="button" onClick={logout}>
        logout
      </button>
    </div>
  );
}

const renderAuth = () =>
  render(
    <AuthProvider>
      <Consumer />
    </AuthProvider>,
  );

describe('AuthContext', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
  });

  it('finishes loading with no user when no token is stored', async () => {
    renderAuth();

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(fetchMe).not.toHaveBeenCalled();
  });

  it('restores the session from a stored token', async () => {
    window.localStorage.setItem('notes.token', 'stored-token');
    fetchMe.mockResolvedValue({ id: 1, email: 'ada@example.com' });

    renderAuth();

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('ada@example.com'));
  });

  it('clears an invalid stored token', async () => {
    window.localStorage.setItem('notes.token', 'stale-token');
    fetchMe.mockRejectedValue(new Error('401'));

    renderAuth();

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(window.localStorage.getItem('notes.token')).toBeNull();
  });

  it('stores the token and user on login', async () => {
    loginRequest.mockResolvedValue({ token: 'fresh-token', user: { id: 2, email: 'new@example.com' } });
    const user = userEvent.setup();
    renderAuth();

    await user.click(screen.getByRole('button', { name: 'login' }));

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('new@example.com'));
    expect(window.localStorage.getItem('notes.token')).toBe('fresh-token');
  });

  it('logs in after signup', async () => {
    signupRequest.mockResolvedValue({ user: { id: 3, email: 'sign@example.com' } });
    loginRequest.mockResolvedValue({ token: 'token-3', user: { id: 3, email: 'sign@example.com' } });

    render(
      <AuthProvider>
        <SignupConsumer />
      </AuthProvider>,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'signup' }));

    await waitFor(() => expect(signupRequest).toHaveBeenCalled());
    expect(loginRequest).toHaveBeenCalledWith({
      email: 'sign@example.com',
      password: 'password123',
    });
  });

  it('logs out locally even when the API call fails', async () => {
    window.localStorage.setItem('notes.token', 'stored-token');
    fetchMe.mockResolvedValue({ id: 4, email: 'bye@example.com' });
    logoutRequest.mockRejectedValue(new Error('500'));

    renderAuth();
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('bye@example.com'));

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'logout' }));

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));
    expect(window.localStorage.getItem('notes.token')).toBeNull();
  });
});

function SignupConsumer() {
  const { signup } = useAuth();
  return (
    <button
      type="button"
      onClick={() =>
        signup({ name: 'Sign Up', email: 'sign@example.com', password: 'password123' })
      }
    >
      signup
    </button>
  );
}
