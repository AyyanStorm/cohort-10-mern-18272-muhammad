import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { verifyEmailRequest } from '../api/auth.js';
import VerifyEmail from '../pages/VerifyEmail.jsx';

jest.mock('../api/auth.js', () => ({
  verifyEmailRequest: jest.fn(),
}));

function renderVerify(entry) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/login" element={<div>Login page</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('VerifyEmail page', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('verifies the token and confirms success', async () => {
    verifyEmailRequest.mockResolvedValue({ message: 'Email verified. You can log in now.' });
    renderVerify('/verify-email?token=abc123');

    expect(await screen.findByRole('heading', { name: 'Email verified' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Email verified');
    expect(verifyEmailRequest).toHaveBeenCalledWith('abc123');
    expect(screen.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', '/login');
  });

  it('shows the API error for an expired or used link', async () => {
    verifyEmailRequest.mockRejectedValue({
      response: { data: { error: { message: 'This verification link is invalid or has expired' } } },
    });
    renderVerify('/verify-email?token=expired');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This verification link is invalid or has expired',
    );
  });

  it('explains a missing token without calling the API', () => {
    renderVerify('/verify-email');

    expect(screen.getByRole('alert')).toHaveTextContent('needs a verification token');
    expect(verifyEmailRequest).not.toHaveBeenCalled();
  });
});
