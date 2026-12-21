import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';

import Forbidden from '../Forbidden.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { hasPermission, isModeratorPlus } from '../../utils/permissions.js';

const NAV = [
  { to: '/admin/overview', label: 'Overview', permission: 'stats:read' },
  { to: '/admin/users', label: 'Users', permission: 'users:read_basic' },
  { to: '/admin/reports', label: 'Reports', permission: 'reports:read' },
  { to: '/admin/shares', label: 'Shares', permission: 'shares:revoke_any' },
  { to: '/admin/audit', label: 'Audit log', permission: 'auditlog:read_own' },
  { to: '/admin/announcements', label: 'Announcements', permission: 'announcements:manage' },
  { to: '/admin/support', label: 'Support access', permission: 'support_access:request' },
  { to: '/admin/settings', label: 'Settings', permission: 'settings:manage' },
];

export default function AdminLayout() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const role = user?.role;
  const allowed = isModeratorPlus(role);

  useEffect(() => {
    if (!allowed) return;
    if (location.pathname === '/admin' || location.pathname === '/admin/') {
      const first = NAV.find((item) => hasPermission(role, item.permission));
      if (first) navigate(first.to, { replace: true });
    }
  }, [allowed, location.pathname, navigate, role]);

  if (!allowed) return <Forbidden />;

  const visible = NAV.filter((item) => hasPermission(role, item.permission));
  return (
    <main id="main-content" className="shell admin-shell">
      <header className="admin-header">
        <div>
          <p className="eyebrow">Administration</p>
          <h1>MemoSpace <em className="heading-accent">admin</em></h1>
        </div>
      </header>
      <nav className="admin-subnav" aria-label="Admin sections">
        {visible.map((item) => (
          <NavLink key={item.to} to={item.to} className={({ isActive }) => `admin-subnav__link${isActive ? ' admin-subnav__link--active' : ''}`}>{item.label}</NavLink>
        ))}
      </nav>
      <Outlet />
    </main>
  );
}

export function RequirePermission({ permission, children }) {
  const { user } = useAuth();
  if (!hasPermission(user?.role, permission)) return <Forbidden />;
  return children;
}
