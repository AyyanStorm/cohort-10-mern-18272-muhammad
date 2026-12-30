import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { loginRequest, logoutRequest, signupRequest } from '../api/auth.js';
import { fetchMe } from '../api/users.js';
import ProtectedRoute from '../components/ProtectedRoute.jsx';
import { AuthProvider, useAuth } from '../context/AuthContext.jsx';
import { cacheUser, getCachedUser, isExplicitlyLoggedOut } from '../utils/offlineStore.js';

// Minimal in-memory BroadcastChannel: delivers a message to every other open
// channel with the same name, like the browser does.
class FakeBroadcastChannel {
  constructor(name) {
    this.name = name;
    this.onmessage = null;
    this.closed = false;
    FakeBroadcastChannel.instances.push(this);
  }

  postMessage(data) {
    FakeBroadcastChannel.sent.push({ name: this.name, data });
    FakeBroadcastChannel.instances
      .filter((channel) => channel !== this && channel.name === this.name && !channel.closed)
      .forEach((channel) => channel.onmessage?.({ data }));
  }

  close() {
    this.closed = true;
  }
}
FakeBroadcastChannel.instances = [];
FakeBroadcastChannel.sent = [];
const originalBroadcastChannel = global.BroadcastChannel;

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

function setOnline(value) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, value });
}

const originalOnLine = Object.getOwnPropertyDescriptor(window.navigator, 'onLine');

const renderAuth = () =>
  render(
    <AuthProvider>
      <Consumer />
    </AuthProvider>,
  );

describe('AuthContext', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.resetAllMocks();
    FakeBroadcastChannel.instances = [];
    FakeBroadcastChannel.sent = [];
    global.BroadcastChannel = FakeBroadcastChannel;
    setOnline(true);
  });

  afterEach(() => {
    if (originalOnLine) Object.defineProperty(window.navigator, 'onLine', originalOnLine);
    else delete window.navigator.onLine;
  });

  afterAll(() => {
    global.BroadcastChannel = originalBroadcastChannel;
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

  it('clears the user on logout and broadcasts the logout event to other tabs', async () => {
    fetchMe.mockResolvedValue({ id: 5, email: 'tabs@example.com' });
    logoutRequest.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderAuth();

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('tabs@example.com'));
    await user.click(screen.getByRole('button', { name: 'logout' }));

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));
    expect(logoutRequest).toHaveBeenCalledTimes(1);
    expect(FakeBroadcastChannel.sent).toContainEqual({
      name: 'notes-auth',
      data: { type: 'logout' },
    });
  });

  it('redirects a second tab to /login when it receives the logout broadcast', async function () {
    fetchMe.mockResolvedValue({ id: 6, email: 'two@example.com' });
    logoutRequest.mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <>
        <AuthProvider>
          <Consumer />
        </AuthProvider>
        <MemoryRouter initialEntries={['/']}>
          <AuthProvider>
            <Routes>
              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <div>Private dashboard</div>
                  </ProtectedRoute>
                }
              />
              <Route path="/login" element={<div>Login page</div>} />
            </Routes>
          </AuthProvider>
        </MemoryRouter>
      </>,
    );

    expect(await screen.findByText('Private dashboard')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('two@example.com'));

    // Tab A logs out; tab B hears the broadcast and leaves the protected page.
    await user.click(screen.getByRole('button', { name: 'logout' }));

    expect(await screen.findByText('Login page')).toBeInTheDocument();
    expect(screen.queryByText('Private dashboard')).not.toBeInTheDocument();
    expect(screen.getByTestId('user')).toHaveTextContent('none');
  });

  it('restores a cached user immediately when offline without calling /users/me', async () => {
    cacheUser({ id: 7, email: 'offline@example.com' });
    setOnline(false);

    renderAuth();

    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(screen.getByTestId('user')).toHaveTextContent('offline@example.com');
    expect(fetchMe).not.toHaveBeenCalled();
  });

  it('revalidates the cached user when the network returns', async () => {
    cacheUser({ id: 8, email: 'old@example.com' });
    setOnline(false);
    fetchMe.mockResolvedValue({ id: 8, email: 'new@example.com' });

    renderAuth();
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('old@example.com'));

    await act(async () => {
      setOnline(true);
      window.dispatchEvent(new Event('online'));
    });

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('new@example.com'));
    expect(fetchMe).toHaveBeenCalledTimes(1);
  });

  it('clears the cached user when online revalidation returns 401', async () => {
    cacheUser({ id: 9, email: 'old@example.com' });
    setOnline(false);
    fetchMe.mockRejectedValue({ response: { status: 401 } });

    renderAuth();
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('old@example.com'));

    await act(async () => {
      setOnline(true);
      window.dispatchEvent(new Event('online'));
    });

    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));
    expect(getCachedUser()).toBeNull();
  });

  it('keeps an offline logout fenced across a remount until the next login', async () => {
    cacheUser({ id: 10, email: 'bye@example.com' });
    setOnline(false);
    logoutRequest.mockRejectedValue(new Error('Network Error'));
    loginRequest.mockResolvedValue({ user: { id: 11, email: 'again@example.com' } });

    const first = renderAuth();
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('bye@example.com'));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'logout' }));
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));
    expect(isExplicitlyLoggedOut()).toBe(true);
    first.unmount();

    fetchMe.mockClear();
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('false'));
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(fetchMe).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'login' }));
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('again@example.com'));
    expect(isExplicitlyLoggedOut()).toBe(false);
  });

  it('clears the logout fence after a successful online logout', async () => {
    fetchMe.mockResolvedValue({ id: 12, email: 'online@example.com' });
    logoutRequest.mockResolvedValue(undefined);

    renderAuth();
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('online@example.com'));
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'logout' }));
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));
    expect(isExplicitlyLoggedOut()).toBe(false);
  });

  it('does not let an in-flight reconnect validation restore the user after logout', async () => {
    cacheUser({ id: 13, email: 'pending@example.com' });
    setOnline(false);
    renderAuth();
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('pending@example.com'));

    let resolveMe;
    fetchMe.mockReturnValue(
      new Promise((resolve) => {
        resolveMe = resolve;
      }),
    );
    logoutRequest.mockRejectedValue(new Error('Network Error'));
    setOnline(true);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(fetchMe).toHaveBeenCalledTimes(1));

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'logout' }));
    await waitFor(() => expect(screen.getByTestId('user')).toHaveTextContent('none'));

    await act(async () => {
      resolveMe({ id: 13, email: 'pending@example.com' });
    });
    expect(screen.getByTestId('user')).toHaveTextContent('none');
    expect(isExplicitlyLoggedOut()).toBe(true);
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
