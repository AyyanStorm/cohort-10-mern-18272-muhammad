import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { useAuth } from '../context/AuthContext.jsx';
import Profile from '../pages/Profile.jsx';

jest.mock('../context/AuthContext.jsx', () => ({ useAuth: jest.fn() }));
jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { success: jest.fn(), error: jest.fn() },
}));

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

function auth(overrides = {}) {
  const value = {
    user: USER,
    logout: jest.fn().mockResolvedValue(undefined),
    updatePreferences: jest.fn().mockResolvedValue(USER),
    updateProfile: jest.fn().mockResolvedValue(USER),
    ...overrides,
  };
  useAuth.mockReturnValue(value);
  return value;
}

describe('Profile page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.removeItem('theme');
    document.documentElement.removeAttribute('data-theme');
  });

  it('shows the editable details and the join date', () => {
    auth();
    renderProfile();

    expect(screen.getByLabelText('Name')).toHaveValue('Ada Lovelace');
    expect(screen.getByLabelText('Email')).toHaveValue('ada@example.com');
    expect(screen.getByText(/Jan 2, 2026/)).toBeInTheDocument();
  });

  it('links back to the dashboard', () => {
    auth();
    renderProfile();

    expect(screen.getByRole('link', { name: 'Back to notes' })).toHaveAttribute('href', '/');
  });

  it('logs out and redirects to login', async () => {
    const { logout } = auth();
    const user = userEvent.setup();

    renderProfile();
    await user.click(screen.getByRole('button', { name: 'Log out' }));

    expect(logout).toHaveBeenCalled();
    expect(await screen.findByText('Login page')).toBeInTheDocument();
  });

  it('saves a new name and only sends what changed', async () => {
    const { updateProfile } = auth();
    const user = userEvent.setup();
    renderProfile();

    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, '  Grace Hopper  ');
    await user.click(screen.getByRole('button', { name: 'Save details' }));

    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ name: 'Grace Hopper' }));
  });

  it('shows the API conflict inline under the email field', async () => {
    const { updateProfile } = auth({
      updateProfile: jest.fn().mockRejectedValue({
        response: {
          data: {
            error: { code: 'EMAIL_IN_USE', message: 'Email is already registered' },
          },
        },
      }),
    });
    const user = userEvent.setup();
    renderProfile();

    const emailInput = screen.getByLabelText('Email');
    await user.clear(emailInput);
    await user.type(emailInput, 'taken@example.com');
    await user.click(screen.getByRole('button', { name: 'Save details' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('That email is already in use');
    expect(updateProfile).toHaveBeenCalledWith({ email: 'taken@example.com' });
    expect(screen.getByLabelText('Email')).toHaveValue('taken@example.com');
  });

  it('shows a validation error under the field the API names', async () => {
    auth({
      updateProfile: jest.fn().mockRejectedValue({
        response: {
          data: {
            error: {
              code: 'VALIDATION_ERROR',
              message: '"name" must be at most 100 characters',
            },
          },
        },
      }),
    });
    const user = userEvent.setup();
    renderProfile();

    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Grace Hopper');
    await user.click(screen.getByRole('button', { name: 'Save details' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('at most 100 characters');
  });

  it('keeps password errors inline: mismatch is caught before the API', async () => {
    const { updateProfile } = auth();
    const user = userEvent.setup();
    renderProfile();

    await user.type(screen.getByLabelText('Current password'), 'password123');
    await user.type(screen.getByLabelText('New password'), 'new-password-1');
    await user.type(screen.getByLabelText('Confirm new password'), 'new-password-2');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('do not match');
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('sends current and new password, then clears the form', async () => {
    const { updateProfile } = auth();
    const user = userEvent.setup();
    renderProfile();

    await user.type(screen.getByLabelText('Current password'), 'password123');
    await user.type(screen.getByLabelText('New password'), 'new-password-1');
    await user.type(screen.getByLabelText('Confirm new password'), 'new-password-1');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith({
        currentPassword: 'password123',
        newPassword: 'new-password-1',
      }),
    );
    expect(screen.getByLabelText('Current password')).toHaveValue('');
  });

  it('shows the API’s wrong-current-password message on that field', async () => {
    auth({
      updateProfile: jest.fn().mockRejectedValue({
        response: {
          data: {
            error: { code: 'INVALID_CURRENT_PASSWORD', message: 'Wrong password' },
          },
        },
      }),
    });
    const user = userEvent.setup();
    renderProfile();

    await user.type(screen.getByLabelText('Current password'), 'wrong-password');
    await user.type(screen.getByLabelText('New password'), 'new-password-1');
    await user.type(screen.getByLabelText('Confirm new password'), 'new-password-1');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Current password is incorrect');
  });

  it('still toggles AI suggestions through the same profile endpoint', async () => {
    const { updatePreferences } = auth();
    const user = userEvent.setup();
    renderProfile();

    await user.click(screen.getByLabelText('AI suggestions'));

    expect(updatePreferences).toHaveBeenCalledWith({ aiSuggestionsEnabled: false });
  });

  it('validates the email format on the client before calling the API', async () => {
    const { updateProfile } = auth();
    const user = userEvent.setup();
    renderProfile();

    const emailInput = screen.getByLabelText('Email');
    await user.clear(emailInput);
    await user.type(emailInput, 'not-an-email');
    await user.click(screen.getByRole('button', { name: 'Save details' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a valid email address.');
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('requires at least 8 characters for the new password before calling the API', async () => {
    const { updateProfile } = auth();
    const user = userEvent.setup();
    renderProfile();

    await user.type(screen.getByLabelText('Current password'), 'password123');
    await user.type(screen.getByLabelText('New password'), 'short');
    await user.type(screen.getByLabelText('Confirm new password'), 'short');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('at least 8 characters');
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('shows "Saved" after the details are saved', async () => {
    auth();
    const user = userEvent.setup();
    renderProfile();

    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Grace Hopper');
    await user.click(screen.getByRole('button', { name: 'Save details' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
  });

  it('disables the save button while the details request is in flight', async () => {
    let resolveSave;
    auth({
      updateProfile: jest.fn(
        () =>
          new Promise((resolve) => {
            resolveSave = resolve;
          }),
      ),
    });
    const user = userEvent.setup();
    renderProfile();

    const nameInput = screen.getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Grace Hopper');
    await user.click(screen.getByRole('button', { name: 'Save details' }));

    const button = screen.getByRole('button', { name: 'Saving…' });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(button).toBeDisabled();

    resolveSave(USER);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save details' })).toBeEnabled());
  });

  it('re-enables the password button and shows "Saved" after a successful change', async () => {
    let resolveSave;
    auth({
      updateProfile: jest.fn(
        () =>
          new Promise((resolve) => {
            resolveSave = resolve;
          }),
      ),
    });
    const user = userEvent.setup();
    renderProfile();

    await user.type(screen.getByLabelText('Current password'), 'password123');
    await user.type(screen.getByLabelText('New password'), 'new-password-1');
    await user.type(screen.getByLabelText('Confirm new password'), 'new-password-1');
    await user.click(screen.getByRole('button', { name: 'Change password' }));

    expect(screen.getByRole('button', { name: 'Changing…' })).toBeDisabled();

    resolveSave(USER);
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Change password' })).toBeEnabled(),
    );
  });

  it('sets data-theme on the document element when the theme toggle changes', async () => {
    const user = userEvent.setup();
    auth();
    renderProfile();

    await user.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(window.localStorage.getItem('theme')).toBe('dark');

    await user.click(screen.getByRole('radio', { name: 'Light' }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(window.localStorage.getItem('theme')).toBe('light');

    // System asks matchMedia; with no dark preference in jsdom that resolves to light.
    await user.click(screen.getByRole('radio', { name: 'System' }));
    expect(window.localStorage.getItem('theme')).toBe('system');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
  });
});
