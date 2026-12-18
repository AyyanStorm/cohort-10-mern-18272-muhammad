import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import SocialAuthButtons from '../components/SocialAuthButtons.jsx';
import {
  getSupabaseClient,
  isSupabaseConfigured,
  redirectBrowser,
} from '../lib/supabase.js';
import { OAUTH_REDIRECT_STORAGE_KEY } from '../utils/oauth.js';

jest.mock('../lib/supabase.js', () => ({
  isSupabaseConfigured: jest.fn(),
  getSupabaseClient: jest.fn(),
  redirectBrowser: jest.fn(),
}));

function renderButtons(props = {}) {
  return render(
    <MemoryRouter>
      <SocialAuthButtons {...props} />
    </MemoryRouter>,
  );
}

describe('SocialAuthButtons', () => {
  let signInWithOAuth;

  beforeEach(() => {
    jest.clearAllMocks();
    window.sessionStorage.clear();
    isSupabaseConfigured.mockReturnValue(true);
    signInWithOAuth = jest.fn();
    getSupabaseClient.mockReturnValue({ auth: { signInWithOAuth } });
  });

  it('renders recognizable Google, Facebook and Apple controls', () => {
    renderButtons();

    expect(screen.getByText('Continue with')).toBeInTheDocument();
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    const facebook = screen.getByRole('button', { name: 'Continue with Facebook' });
    const apple = screen.getByRole('button', { name: 'Continue with Apple' });
    for (const button of [google, facebook, apple]) {
      expect(button).toBeInTheDocument();
      expect(button.querySelector('svg')).toBeInTheDocument();
      expect(button).toHaveTextContent('');
    }
    expect(screen.getByLabelText('Social sign in')).toBeInTheDocument();
  });

  it('starts Google OAuth through Supabase PKCE and blocks simultaneous requests', async () => {
    let resolveOAuth;
    signInWithOAuth.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveOAuth = resolve;
        }),
    );
    const user = userEvent.setup();
    renderButtons();

    const google = screen.getByRole('button', { name: 'Continue with Google' });
    await user.click(google);

    expect(signInWithOAuth).toHaveBeenCalledTimes(1);
    expect(signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
        skipBrowserRedirect: true,
      },
    });

    // Loading state + every social button locked while in flight.
    expect(google).toBeDisabled();
    expect(google).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Connecting to Google…' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue with Facebook' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Continue with Apple' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Connecting to Google…' }).querySelector('.social-auth__spinner')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Continue with Facebook' }));
    expect(signInWithOAuth).toHaveBeenCalledTimes(1);

    resolveOAuth({
      data: { url: 'https://test-project.supabase.co/auth/v1/authorize?provider=google' },
      error: null,
    });

    await waitFor(() =>
      expect(redirectBrowser).toHaveBeenCalledWith(
        'https://test-project.supabase.co/auth/v1/authorize?provider=google',
      ),
    );
  });

  it('supports Facebook and Apple provider buttons and remembers the return path', async () => {
    signInWithOAuth.mockResolvedValue({
      data: { url: 'https://test-project.supabase.co/auth/v1/authorize' },
      error: null,
    });
    const user = userEvent.setup();
    window.sessionStorage.setItem(OAUTH_REDIRECT_STORAGE_KEY, '');
    renderButtons({ redirectTo: '/notes/new' });

    await user.click(screen.getByRole('button', { name: 'Continue with Apple' }));

    expect(signInWithOAuth).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'apple' }),
    );
    expect(window.sessionStorage.getItem(OAUTH_REDIRECT_STORAGE_KEY)).toBe('/notes/new');
  });

  it('shows a clear error and re-enables the buttons when OAuth cannot start', async () => {
    signInWithOAuth.mockRejectedValue(new Error('access_denied: user cancelled'));
    const user = userEvent.setup();
    renderButtons();

    await user.click(screen.getByRole('button', { name: 'Continue with Google' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sign in was cancelled. You can try again whenever you are ready.',
    );
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
    expect(redirectBrowser).not.toHaveBeenCalled();
  });

  it('explains missing Supabase configuration instead of faking a login', async () => {
    isSupabaseConfigured.mockReturnValue(false);
    getSupabaseClient.mockReturnValue(null);
    const user = userEvent.setup();
    renderButtons();

    await user.click(screen.getByRole('button', { name: 'Continue with Facebook' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Social sign-in is not configured yet',
    );
    expect(signInWithOAuth).not.toHaveBeenCalled();
    expect(redirectBrowser).not.toHaveBeenCalled();
  });

  it('shows an error if the provider returns no redirect URL', async () => {
    signInWithOAuth.mockResolvedValue({ data: { url: null }, error: null });
    const user = userEvent.setup();
    renderButtons();

    await user.click(screen.getByRole('button', { name: 'Continue with Google' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The sign-in provider did not return a redirect URL.',
    );
    expect(redirectBrowser).not.toHaveBeenCalled();
  });

  it('disables social buttons while the email form is submitting', () => {
    renderButtons({ disabled: true });

    for (const name of ['Continue with Google', 'Continue with Facebook', 'Continue with Apple']) {
      expect(screen.getByRole('button', { name })).toBeDisabled();
    }
  });
});
