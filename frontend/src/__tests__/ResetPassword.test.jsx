import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { resetPasswordRequest } from '../api/auth.js';
import ResetPassword from '../pages/ResetPassword.jsx';

jest.mock('../api/auth.js', () => ({
  resetPasswordRequest: jest.fn(),
}));

const TOKEN = 'a'.repeat(64);

function renderPage(url = `/reset?token=${TOKEN}`) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <ResetPassword />
    </MemoryRouter>,
  );
}

describe('Reset password page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetPasswordRequest.mockResolvedValue({ message: 'Password updated.' });
  });

  it('explains when the page is opened without a token', () => {
    renderPage('/reset');

    expect(screen.getByRole('heading', { name: 'Reset link missing' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request a new link' })).toHaveAttribute(
      'href',
      '/forgot',
    );
  });

  it('refuses mismatched passwords without calling the API', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('New password'), 'password123');
    await user.type(screen.getByLabelText('Confirm new password'), 'password124');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('do not match');
    expect(resetPasswordRequest).not.toHaveBeenCalled();
  });

  it('submits the token from the URL and confirms the change', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('New password'), 'password123');
    await user.type(screen.getByLabelText('Confirm new password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(resetPasswordRequest).toHaveBeenCalledWith({ token: TOKEN, password: 'password123' });
    expect(await screen.findByText(/password is updated/i)).toBeInTheDocument();
  });

  it('surfaces an expired or already-used link', async () => {
    const user = userEvent.setup();
    resetPasswordRequest.mockRejectedValue({
      response: {
        data: { error: { message: 'This reset link is invalid or has expired', code: 'INVALID_RESET_TOKEN' } },
      },
    });
    renderPage();

    await user.type(screen.getByLabelText('New password'), 'password123');
    await user.type(screen.getByLabelText('Confirm new password'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Set new password' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('invalid or has expired');
    expect(screen.getByRole('link', { name: 'Request another one' })).toHaveAttribute(
      'href',
      '/forgot',
    );
  });
});
