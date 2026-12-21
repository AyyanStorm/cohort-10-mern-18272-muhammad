import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import { adminApi } from '../api/admin.js';
import Sidebar from '../components/Sidebar.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import AdminLayout from '../pages/admin/AdminLayout.jsx';
import AdminUserDetail from '../pages/admin/AdminUserDetail.jsx';

jest.mock('../context/AuthContext.jsx', () => ({ useAuth: jest.fn() }));
jest.mock('../api/admin.js', () => ({
  adminApi: {
    user: jest.fn(),
    changeRole: jest.fn(),
    suspendUser: jest.fn(),
    unsuspendUser: jest.fn(),
    forceLogout: jest.fn(),
    forcePasswordReset: jest.fn(),
    setLimits: jest.fn(),
    setFlags: jest.fn(),
    deleteUser: jest.fn(),
    restoreUser: jest.fn(),
    getAccessLog: jest.fn(),
  },
  getAccessLog: jest.fn().mockResolvedValue({ entries: [] }),
  getActiveAnnouncements: jest.fn().mockResolvedValue({ announcements: [] }),
}));
jest.mock('react-hot-toast', () => ({ __esModule: true, default: { success: jest.fn(), error: jest.fn() } }));

function setActor(role) {
  useAuth.mockReturnValue({ user: { id: 99, name: 'Actor', email: 'actor@example.com', role }, logout: jest.fn() });
}

describe('admin frontend guards, nav visibility and confirm dialogs', () => {
  beforeEach(() => { jest.clearAllMocks(); });

  it('shows a 403 page for non-staff users and hides admin pages by role', async () => {
    setActor('user');
    const { unmount } = render(
      <MemoryRouter initialEntries={['/admin/reports']}>
        <Routes><Route path="/admin" element={<AdminLayout />}><Route path="reports" element={<div>Reports page</div>} /></Route></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText(/don’t have/i)).toBeInTheDocument();
    expect(screen.queryByText('Reports page')).not.toBeInTheDocument();
    unmount();

    setActor('moderator');
    const mod = render(
      <MemoryRouter initialEntries={['/admin/reports']}>
        <Routes><Route path="/admin" element={<AdminLayout />}><Route path="reports" element={<div>Reports page</div>} /></Route></Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByText('Reports page')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reports' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Users' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Announcements' })).not.toBeInTheDocument();
    mod.unmount();
  });

  it('renders the Admin sidebar item only for moderator and above', () => {
    const base = {
      open: true, onClose: jest.fn(), section: 'all', categories: [], tags: [], activeCategoryId: null, activeTagId: null,
      onSelectSection: jest.fn(), onSelectCategory: jest.fn(), onSelectTag: jest.fn(), onManageCategories: jest.fn(), onManageTags: jest.fn(),
      onOpenAdmin: jest.fn(),
    };
    const { rerender } = render(<Sidebar {...base} userRole="user" />);
    expect(screen.queryByRole('button', { name: 'Admin' })).not.toBeInTheDocument();
    rerender(<Sidebar {...base} userRole="moderator" />);
    expect(screen.getByRole('button', { name: 'Admin' })).toBeInTheDocument();
  });

  it('requires password re-entry for role changes and exact email + password for deletion', async () => {
    setActor('admin');
    const target = { id: 7, name: 'Target User', email: 'target@example.com', role: 'user', status: 'active', lastLoginAt: null, createdAt: '2026-01-01', featureFlags: {}, aiDailyLimit: null, storageLimitMb: null };
    adminApi.user.mockResolvedValue({
      user: target,
      metadata: { counts: { notes: 2, folders: 1, tags: 3 }, storageUsedBytes: 1024, aiCallsToday: 1, aiCallsThisMonth: 2, activeSessions: 1, shareLinks: 0, statusHistory: [] },
    });
    adminApi.changeRole.mockResolvedValue({ user: { ...target, role: 'moderator' } });
    adminApi.deleteUser.mockResolvedValue({});

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/admin/users/7']}>
        <Routes><Route path="/admin/users/:id" element={<AdminUserDetail />} /></Routes>
      </MemoryRouter>,
    );
    await screen.findByText('Target User');
    await user.click(screen.getByRole('button', { name: 'Change role' }));
    const roleDialog = screen.getByRole('dialog', { name: 'Change role' });
    const rolePassword = roleDialog.querySelector('#role-password');
    expect(rolePassword).toBeInTheDocument();
    await user.selectOptions(roleDialog.querySelector('#role-select'), 'moderator');
    await user.type(rolePassword, 'admin-password');
    await user.click(roleDialog.querySelector('button[type="submit"]'));
    await waitFor(() => expect(adminApi.changeRole).toHaveBeenCalledWith('7', { role: 'moderator', password: 'admin-password' }));

    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const deleteDialog = screen.getByRole('dialog', { name: 'Delete target@example.com' });
    await user.type(deleteDialog.querySelector('#delete-email'), 'wrong@example.com');
    await user.type(deleteDialog.querySelector('#delete-password'), 'admin-password');
    await user.click(deleteDialog.querySelector('button[type="submit"]'));
    expect(adminApi.deleteUser).not.toHaveBeenCalled();
    await user.clear(deleteDialog.querySelector('#delete-email'));
    await user.type(deleteDialog.querySelector('#delete-email'), 'target@example.com');
    await user.click(deleteDialog.querySelector('button[type="submit"]'));
    await waitFor(() => expect(adminApi.deleteUser).toHaveBeenCalledWith('7', expect.objectContaining({ email: 'target@example.com', password: 'admin-password' })));
  });
});
