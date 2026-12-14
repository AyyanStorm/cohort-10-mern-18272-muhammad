import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import toast from 'react-hot-toast';
import { MemoryRouter } from 'react-router-dom';

import { apiClient, RATE_LIMIT_MESSAGE } from '../api/client.js';
import ForgotPassword from '../pages/ForgotPassword.jsx';

jest.mock('react-hot-toast', () => ({
  __esModule: true,
  default: { error: jest.fn(), success: jest.fn() },
}));

describe('rate limiting (429) in the UI', () => {
  const originalAdapter = apiClient.defaults.adapter;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  afterEach(() => {
    apiClient.defaults.adapter = originalAdapter;
  });

  it('shows the slow-down toast once, does not retry, and leaves the form state intact', async () => {
    const adapter = jest.fn((config) => {
      const error = new Error('Request failed with status code 429');
      error.config = config;
      error.response = {
        status: 429,
        statusText: 'Too Many Requests',
        headers: {},
        config,
        data: {
          success: false,
          error: { code: 'RATE_LIMITED', message: 'Too many requests, slow down' },
        },
      };
      return Promise.reject(error);
    });
    apiClient.defaults.adapter = adapter;

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/forgot']}>
        <ForgotPassword />
      </MemoryRouter>,
    );

    const email = screen.getByLabelText('Email');
    await user.type(email, 'ada@example.com');
    await user.click(screen.getByRole('button', { name: 'Send reset link' }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(RATE_LIMIT_MESSAGE, { id: 'rate-limited' }),
    );
    expect(RATE_LIMIT_MESSAGE).toBe('Slow down a little, try again in a moment');

    // No automatic retry: exactly one request left the client.
    expect(adapter).toHaveBeenCalledTimes(1);

    // The form the user was typing in is untouched and still on screen.
    expect(email).toHaveValue('ada@example.com');
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeInTheDocument();
    expect(screen.queryByText(/we've sent a reset link/i)).not.toBeInTheDocument();
  });
});
