import { render, screen, waitFor, within } from '@testing-library/react';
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

  it('shows the account details option and opens the editable details with join date in a dialog', async () => {
    auth();
    const user = userEvent.setup();
    renderProfile();

    expect(screen.queryByLabelText('Name')).not.toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: 'Account details' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');

    await user.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Account details' });
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Ada Lovelace');
    expect(within(dialog).getByLabelText('Email')).toHaveValue('ada@example.com');
    expect(within(dialog).getByText(/Jan 2, 2026/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Name')).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('links back to the dashboard', () => {
    auth();
    renderProfile();

    expect(screen.getByRole('link', { name: 'Back to notes' })).toHaveAttribute('href', '/');
  });

  it('does not show a separate log out button on the profile page', () => {
    auth();
    renderProfile();

    expect(screen.queryByRole('button', { name: /log out/i })).not.toBeInTheDocument();
  });

  it('saves a new name and only sends what changed, then closes the dialog', async () => {
    const { updateProfile } = auth();
    const user = userEvent.setup();
    renderProfile();

    await user.click(screen.getByRole('button', { name: 'Account details' }));
    const dialog = screen.getByRole('dialog', { name: 'Account details' });
    const nameInput = within(dialog).getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, '  Grace Hopper  ');
    await user.click(within(dialog).getByRole('button', { name: 'Save details' }));

    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ name: 'Grace Hopper' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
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

    await user.click(screen.getByRole('button', { name: 'Account details' }));
    const dialog = screen.getByRole('dialog', { name: 'Account details' });
    const emailInput = within(dialog).getByLabelText('Email');
    await user.clear(emailInput);
    await user.type(emailInput, 'taken@example.com');
    await user.click(within(dialog).getByRole('button', { name: 'Save details' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'That email is already in use',
    );
    expect(updateProfile).toHaveBeenCalledWith({ email: 'taken@example.com' });
    expect(within(dialog).getByLabelText('Email')).toHaveValue('taken@example.com');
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

    await user.click(screen.getByRole('button', { name: 'Account details' }));
    const dialog = screen.getByRole('dialog', { name: 'Account details' });
    const nameInput = within(dialog).getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Grace Hopper');
    await user.click(within(dialog).getByRole('button', { name: 'Save details' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'at most 100 characters',
    );
  });

  it('shows the change password option and opens the full form in a dialog', async () => {
    const user = userEvent.setup();
    auth();
    renderProfile();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Current password')).not.toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: 'Change password' });
    expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Change password' });
    expect(within(dialog).getByLabelText('Current password')).toHaveFocus();
    expect(within(dialog).getByLabelText('New password')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Confirm new password')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Update password' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe('');
  });

  it('keeps password errors inline: mismatch is caught before the API', async () => {
    const { updateProfile } = auth();
    const user = userEvent.setup();
    renderProfile();

    await user.click(screen.getByRole('button', { name: 'Change password' }));
    const dialog = screen.getByRole('dialog', { name: 'Change password' });
    await user.type(within(dialog).getByLabelText('Current password'), 'password123');
    await user.type(within(dialog).getByLabelText('New password'), 'new-password-1');
    await user.type(within(dialog).getByLabelText('Confirm new password'), 'new-password-2');
    await user.click(within(dialog).getByRole('button', { name: 'Update password' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('do not match');
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('sends current and new password, then closes the dialog', async () => {
    const { updateProfile } = auth();
    const user = userEvent.setup();
    renderProfile();

    await user.click(screen.getByRole('button', { name: 'Change password' }));
    const dialog = screen.getByRole('dialog', { name: 'Change password' });
    await user.type(within(dialog).getByLabelText('Current password'), 'password123');
    await user.type(within(dialog).getByLabelText('New password'), 'new-password-1');
    await user.type(within(dialog).getByLabelText('Confirm new password'), 'new-password-1');
    await user.click(within(dialog).getByRole('button', { name: 'Update password' }));

    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith({
        currentPassword: 'password123',
        newPassword: 'new-password-1',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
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

    await user.click(screen.getByRole('button', { name: 'Change password' }));
    const dialog = screen.getByRole('dialog', { name: 'Change password' });
    await user.type(within(dialog).getByLabelText('Current password'), 'wrong-password');
    await user.type(within(dialog).getByLabelText('New password'), 'new-password-1');
    await user.type(within(dialog).getByLabelText('Confirm new password'), 'new-password-1');
    await user.click(within(dialog).getByRole('button', { name: 'Update password' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Current password is incorrect',
    );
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

    await user.click(screen.getByRole('button', { name: 'Account details' }));
    const dialog = screen.getByRole('dialog', { name: 'Account details' });
    const emailInput = within(dialog).getByLabelText('Email');
    await user.clear(emailInput);
    await user.type(emailInput, 'not-an-email');
    await user.click(within(dialog).getByRole('button', { name: 'Save details' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Enter a valid email address.',
    );
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('requires at least 8 characters for the new password before calling the API', async () => {
    const { updateProfile } = auth();
    const user = userEvent.setup();
    renderProfile();

    await user.click(screen.getByRole('button', { name: 'Change password' }));
    const dialog = screen.getByRole('dialog', { name: 'Change password' });
    await user.type(within(dialog).getByLabelText('Current password'), 'password123');
    await user.type(within(dialog).getByLabelText('New password'), 'short');
    await user.type(within(dialog).getByLabelText('Confirm new password'), 'short');
    await user.click(within(dialog).getByRole('button', { name: 'Update password' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('at least 8 characters');
    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('closes the account details dialog after the details are saved', async () => {
    const { updateProfile } = auth();
    const user = userEvent.setup();
    renderProfile();

    const trigger = screen.getByRole('button', { name: 'Account details' });
    await user.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Account details' });
    const nameInput = within(dialog).getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Grace Hopper');
    await user.click(within(dialog).getByRole('button', { name: 'Save details' }));

    await waitFor(() => expect(updateProfile).toHaveBeenCalledWith({ name: 'Grace Hopper' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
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

    await user.click(screen.getByRole('button', { name: 'Account details' }));
    const dialog = screen.getByRole('dialog', { name: 'Account details' });
    const nameInput = within(dialog).getByLabelText('Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Grace Hopper');
    await user.click(within(dialog).getByRole('button', { name: 'Save details' }));

    const button = within(dialog).getByRole('button', { name: 'Saving…' });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(button).toBeDisabled();

    resolveSave(USER);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('re-enables the password button while saving and closes the dialog after success', async () => {
    let resolveSave;
    const { updateProfile } = auth({
      updateProfile: jest.fn(
        () =>
          new Promise((resolve) => {
            resolveSave = resolve;
          }),
      ),
    });
    const user = userEvent.setup();
    renderProfile();

    const trigger = screen.getByRole('button', { name: 'Change password' });
    await user.click(trigger);
    const dialog = screen.getByRole('dialog', { name: 'Change password' });
    await user.type(within(dialog).getByLabelText('Current password'), 'password123');
    await user.type(within(dialog).getByLabelText('New password'), 'new-password-1');
    await user.type(within(dialog).getByLabelText('Confirm new password'), 'new-password-1');
    await user.click(within(dialog).getByRole('button', { name: 'Update password' }));

    const savingButton = within(dialog).getByRole('button', { name: 'Changing…' });
    expect(savingButton).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Close change password dialog' })).toBeEnabled();

    resolveSave(USER);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(updateProfile).toHaveBeenCalledWith({
      currentPassword: 'password123',
      newPassword: 'new-password-1',
    });
    expect(trigger).toHaveFocus();
  });

  it('switches theme with the profile pill toggle and removes the Appearance card', async () => {
    const user = userEvent.setup();
    auth();
    renderProfile();

    expect(screen.queryByRole('heading', { name: 'Appearance' })).not.toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: 'Dark mode' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');

    await user.click(toggle);
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(window.localStorage.getItem('theme')).toBe('light');
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    expect(toggle.querySelector('.theme-switch__track')).toHaveClass('theme-switch__track--stretch');

    await user.click(toggle);
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(window.localStorage.getItem('theme')).toBe('dark');
    expect(toggle).toHaveAttribute('aria-checked', 'true');
  });
});
