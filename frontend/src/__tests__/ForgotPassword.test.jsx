import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

import { forgotPasswordRequest } from '../api/auth.js';
import ForgotPassword from '../pages/ForgotPassword.jsx';

jest.mock('../api/auth.js', () => ({
  forgotPasswordRequest: jest.fn(),
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/forgot']}>
      <ForgotPassword />
    </MemoryRouter>,
  );
}

describe('Forgot password page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    forgotPasswordRequest.mockResolvedValue({ message: 'If that email is registered…' });
  });

  it('sends the trimmed email and shows the neutral confirmation', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText('Email'), '  ada@example.com  ');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(forgotPasswordRequest).toHaveBeenCalledWith('ada@example.com');
    expect(
      await screen.findByText(
        "If an account exists for that email, we've sent a reset link. It is valid for 30 minutes.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to log in' })).toHaveAttribute('href', '/login');
  });

  it('shows the server message when the request fails', async () => {
    const user = userEvent.setup();
    forgotPasswordRequest.mockRejectedValue({
      response: { data: { error: { message: 'Too many attempts, try again later' } } },
    });
    renderPage();

    await user.type(screen.getByLabelText('Email'), 'ada@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts');
    expect(screen.queryByText(/sent a reset link/i)).not.toBeInTheDocument();
  });
});
