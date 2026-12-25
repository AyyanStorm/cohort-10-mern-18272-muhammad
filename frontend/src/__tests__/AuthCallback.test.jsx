import { StrictMode } from 'react';

import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { fetchMe } from '../api/users.js';
import { useAuth } from '../context/AuthContext.jsx';
import { getSupabaseClient } from '../lib/supabase.js';
import AuthCallback from '../pages/AuthCallback.jsx';
import { OAUTH_REDIRECT_STORAGE_KEY } from '../utils/oauth.js';
import { hardRedirect } from '../utils/redirect.js';

jest.mock('../context/AuthContext.jsx', () => ({ useAuth: jest.fn() }));
jest.mock('../api/users.js', () => ({ fetchMe: jest.fn() }));
jest.mock('../utils/redirect.js', () => ({
  ...jest.requireActual('../utils/redirect.js'),
  hardRedirect: jest.fn(),
}));
jest.mock('../lib/supabase.js', () => ({
  getSupabaseClient: jest.fn(),
  isSupabaseConfigured: jest.fn(() => true),
  redirectBrowser: jest.fn(),
}));

function renderCallback(entry, { strict = false } = {}) {
  const tree = (
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route path="/login" element={<div>Login page</div>} />
        <Route path="/" element={<div>Dashboard page</div>} />
        <Route path="/notes/new" element={<div>New note page</div>} />
      </Routes>
    </MemoryRouter>
  );
  return render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}

describe('AuthCallback page', () => {
  let loginWithSupabase;
  let exchangeCodeForSession;
  let signOut;

  beforeEach(() => {
    jest.clearAllMocks();
    window.sessionStorage.clear();
    window.history.pushState({}, '', '/auth/callback');
    loginWithSupabase = jest.fn().mockResolvedValue({ id: 1, email: 'ada@example.com' });
    useAuth.mockReturnValue({ loginWithSupabase });
    exchangeCodeForSession = jest.fn().mockResolvedValue({
      data: { session: { access_token: 'supabase-access-token' } },
      error: null,
    });
    signOut = jest.fn().mockResolvedValue({ error: null });
    fetchMe.mockRejectedValue(new Error('no session'));
    getSupabaseClient.mockReturnValue({
      auth: { exchangeCodeForSession, signOut },
    });
  });

  afterEach(() => {
    delete window.Capacitor;
  });

  it('relays a native sign-in from the browser callback without exchanging the code', async () => {
    const entry = '/auth/callback?native=1&code=pkce-code-123&state=abc';
    window.history.pushState({}, '', entry);
    renderCallback(entry);

    expect(hardRedirect).toHaveBeenCalledWith(
      'memospace://auth/callback?code=pkce-code-123&state=abc',
    );
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(loginWithSupabase).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Open MemoSpace' })).toHaveAttribute(
      'href',
      'memospace://auth/callback?code=pkce-code-123&state=abc',
    );
  });

  it('exchanges the code inside the native WebView even when the native marker is present', async () => {
    window.Capacitor = { isNativePlatform: () => true };
    const entry = '/auth/callback?native=1&code=pkce-code-123';
    window.history.pushState({}, '', entry);
    renderCallback(entry);

    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
    expect(exchangeCodeForSession).toHaveBeenCalledWith('pkce-code-123');
  });

  it('exchanges the PKCE code, bridges the session and lands on the dashboard', async () => {
    window.history.pushState({}, '', '/auth/callback?code=pkce-code-123');
    renderCallback('/auth/callback?code=pkce-code-123');

    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
    expect(exchangeCodeForSession).toHaveBeenCalledWith('pkce-code-123');
    expect(loginWithSupabase).toHaveBeenCalledWith('supabase-access-token');
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
  });

  it('returns to the saved protected path after sign in', async () => {
    window.history.pushState({}, '', '/auth/callback?code=pkce-code-123');
    window.sessionStorage.setItem(OAUTH_REDIRECT_STORAGE_KEY, '/notes/new');
    renderCallback('/auth/callback?code=pkce-code-123');

    expect(await screen.findByText('New note page')).toBeInTheDocument();
    expect(window.sessionStorage.getItem(OAUTH_REDIRECT_STORAGE_KEY)).toBeNull();
  });

  it('ignores unsafe redirect targets from storage', async () => {
    window.history.pushState({}, '', '/auth/callback?code=pkce-code-123');
    window.sessionStorage.setItem(OAUTH_REDIRECT_STORAGE_KEY, 'https://evil.example');
    renderCallback('/auth/callback?code=pkce-code-123');

    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
  });

  it('shows a cancelled message for access_denied and does not call the backend', async () => {
    const entry = '/auth/callback?error=access_denied&error_description=User+denied+access';
    window.history.pushState({}, '', entry);
    renderCallback(entry);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sign in was cancelled. You can try again whenever you are ready.',
    );
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
    expect(loginWithSupabase).not.toHaveBeenCalled();
    expect(screen.getByRole('link', { name: 'Back to log in' })).toHaveAttribute('href', '/login');
  });

  it('shows a clear error when the callback has no code', async () => {
    renderCallback('/auth/callback');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'missing its authorization code',
    );
    expect(loginWithSupabase).not.toHaveBeenCalled();
  });

  it('shows an error when the code exchange fails', async () => {
    window.history.pushState({}, '', '/auth/callback?code=bad-code');
    exchangeCodeForSession.mockResolvedValue({
      data: null,
      error: { message: 'Invalid authorization code' },
    });
    renderCallback('/auth/callback?code=bad-code');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid authorization code',
    );
    expect(loginWithSupabase).not.toHaveBeenCalled();
  });

  it('shows the configuration message when Supabase env is missing', async () => {
    window.history.pushState({}, '', '/auth/callback?code=pkce-code-123');
    getSupabaseClient.mockReturnValue(null);
    renderCallback('/auth/callback?code=pkce-code-123');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Social sign-in is not configured yet',
    );
    expect(loginWithSupabase).not.toHaveBeenCalled();
  });

  it('sends an already-authenticated user to the app when the callback URL is reused', async () => {
    window.history.pushState({}, '', '/auth/callback?code=already-used');
    exchangeCodeForSession.mockResolvedValue({
      data: null,
      error: { message: 'Invalid authorization code' },
    });
    fetchMe.mockResolvedValue({ id: 4, email: 'ada@example.com' });
    renderCallback('/auth/callback?code=already-used');

    await waitFor(() => expect(hardRedirect).toHaveBeenCalledWith('/'));
  });

  it('handles the React StrictMode double effect without exchanging twice', async () => {
    window.history.pushState({}, '', '/auth/callback?code=pkce-code-123');
    renderCallback('/auth/callback?code=pkce-code-123', { strict: true });

    expect(await screen.findByText('Dashboard page')).toBeInTheDocument();
    await waitFor(() => expect(exchangeCodeForSession).toHaveBeenCalledTimes(1));
    expect(loginWithSupabase).toHaveBeenCalledTimes(1);
  });
});
