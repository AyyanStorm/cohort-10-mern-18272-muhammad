import { render, screen } from '@testing-library/react';

import App from '../App.jsx';

jest.mock('../api/users.js', () => ({ fetchMe: jest.fn() }));
jest.mock('../api/auth.js', () => ({
  loginRequest: jest.fn(),
  signupRequest: jest.fn(),
  logoutRequest: jest.fn(),
}));

describe('App', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.history.pushState({}, '', '/');
  });

  it('shows the login screen for anonymous visitors', async () => {
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });
});
