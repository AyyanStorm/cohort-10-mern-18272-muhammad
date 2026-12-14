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

  it('asks the API who the session belongs to on boot', async () => {
    fetchMe.mockRejectedValue(new Error('401'));

    renderAuth();

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    // There is no local token to check any more, so the cookie is the only way.
    expect(fetchMe).toHaveBeenCalledTimes(1);
  });

  it('restores the session from the cookie', async () => {
    fetchMe.mockResolvedValue({ id: 1, email: 'ada@example.com' });

    renderAuth();

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('ada@example.com'));
  });

  it('stays logged out when the cookie is invalid', async () => {
    fetchMe.mockRejectedValue(new Error('401'));

    renderAuth();

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(window.localStorage.getItem('notes.token')).toBeNull();
  });

  it('sets the user on login without storing a token', async () => {
    loginRequest.mockResolvedValue({ token: 'fresh-token', user: { id: 2, email: 'new@example.com' } });
    const user = userEvent.setup();
    renderAuth();

    await user.click(screen.getByRole('button', { name: 'login' }));

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('new@example.com'));
    expect(window.localStorage.getItem('notes.token')).toBeNull();
  });

  it('logs in directly after signup, without a second login call', async () => {
    signupRequest.mockResolvedValue({ user: { id: 3, email: 'sign@example.com' } });

    render(
      <AuthProvider>
        <SignupConsumer />
      </AuthProvider>,
    );

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'signup' }));

    await waitFor(() => expect(signupRequest).toHaveBeenCalled());
    expect(loginRequest).not.toHaveBeenCalled();
  });

  it('logs out locally even when the API call fails', async () => {
    fetchMe.mockResolvedValue({ id: 4, email: 'bye@example.com' });
    logoutRequest.mockRejectedValue(new Error('500'));

    renderAuth();
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('bye@example.com'));

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'logout' }));

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));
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
