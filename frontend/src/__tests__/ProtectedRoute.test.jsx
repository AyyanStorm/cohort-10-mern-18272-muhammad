import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { fetchMe } from '../api/users.js';
import { AuthProvider } from '../context/AuthContext.jsx';
import ProtectedRoute from '../components/ProtectedRoute.jsx';

jest.mock('../api/auth.js', () => ({
  loginRequest: jest.fn(),
  signupRequest: jest.fn(),
  logoutRequest: jest.fn(),
}));
jest.mock('../api/users.js', () => ({ fetchMe: jest.fn() }));

function renderProtected(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<div>Login page</div>} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <div>Private dashboard</div>
              </ProtectedRoute>
            }
          />
        </Routes>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe('ProtectedRoute', () => {
  beforeEach(() => {
    window.localStorage.clear();
    jest.clearAllMocks();
  });

  it('redirects unauthenticated visitors to the login page', async () => {
    renderProtected();

    expect(await screen.findByText('Login page')).toBeInTheDocument();
  });

  it('renders children for an authenticated session', async () => {
    window.localStorage.setItem('notes.token', 'valid-token');
    fetchMe.mockResolvedValue({ id: 1, email: 'ada@example.com' });

    renderProtected();

    expect(await screen.findByText('Private dashboard')).toBeInTheDocument();
  });

  it('redirects when the stored token is rejected', async () => {
    window.localStorage.setItem('notes.token', 'expired-token');
    fetchMe.mockRejectedValue(new Error('401'));

    renderProtected();

    expect(await screen.findByText('Login page')).toBeInTheDocument();
  });
});
