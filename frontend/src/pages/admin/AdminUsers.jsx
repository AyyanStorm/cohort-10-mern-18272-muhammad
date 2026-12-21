import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

import { adminApi } from '../../api/admin.js';
import { Btn, Card, Chip, EmptyState, ErrorState, FormDialog, Menu, Skeleton } from '../../components/AdminUi.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getErrorMessage } from '../../utils/errors.js';
import { ROLE_LABELS, canManageUser, hasPermission } from '../../utils/permissions.js';

export default function AdminUsers() {
  const { user: actor } = useAuth();
  const navigate = useNavigate();
  const [query, setQuery] = useState({ search: '', role: '', status: '', page: 1, sort: 'created_at', order: 'desc' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [suspending, setSuspending] = useState(null);
  const [form, setForm] = useState({ reason: '', until: '' });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const params = Object.fromEntries(Object.entries(query).filter(([, v]) => v !== '' && v !== undefined));
    try { setData(await adminApi.users(params)); } catch (err) { setError(getErrorMessage(err, 'Could not load users.')); } finally { setLoading(false); }
  }, [query]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);

  const suspend = async () => {
    if (!suspending) return;
    setBusy(true);
    try {
      await adminApi.suspendUser(suspending.id, { reason: form.reason, ...(form.until ? { until: new Date(form.until).toISOString() } : {}) });
      toast.success('User suspended'); setSuspending(null); setForm({ reason: '', until: '' }); await load();
    } catch (err) { toast.error(getErrorMessage(err, 'Could not suspend user')); } finally { setBusy(false); }
  };
  const forceLogout = async (target) => {
    try { await adminApi.forceLogout(target.id); toast.success('Sessions revoked'); await load(); } catch (err) { toast.error(getErrorMessage(err, 'Could not revoke sessions')); }
  };
  const canAct = (target) => hasPermission(actor?.role, 'users:suspend_temp') && canManageUser(actor?.role, target.role);

  return (
    <div className="admin-stack">
      <Card title="Users" actions={<span className="muted">{data ? `${data.pagination.total} total` : ''}</span>}>
        <div className="admin-filters">
          <input aria-label="Search users by name or email" placeholder="Search name or email" value={query.search} onChange={(e) => setQuery((q) => ({ ...q, search: e.target.value, page: 1 }))} />
          <select aria-label="Filter by role" value={query.role} onChange={(e) => setQuery((q) => ({ ...q, role: e.target.value, page: 1 }))}>
            <option value="">All roles</option><option value="user">User</option><option value="moderator">Moderator</option><option value="admin">Admin</option><option value="super_admin">Super admin</option>
          </select>
          <select aria-label="Filter by status" value={query.status} onChange={(e) => setQuery((q) => ({ ...q, status: e.target.value, page: 1 }))}>
            <option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="deleted">Deleted</option>
          </select>
          <select aria-label="Sort users" value={query.sort} onChange={(e) => setQuery((q) => ({ ...q, sort: e.target.value }))}>
            <option value="created_at">Newest</option><option value="name">Name</option><option value="email">Email</option><option value="role">Role</option>
          </select>
          <Btn tone="ghost" onClick={() => setQuery((q) => ({ ...q, order: q.order === 'asc' ? 'desc' : 'asc' }))}>{query.order === 'asc' ? 'Ascending' : 'Descending'}</Btn>
        </div>
        {loading ? <Skeleton rows={4} /> : error ? <ErrorState message={error} onRetry={load} /> : !data?.users?.length ? <EmptyState>No users match these filters.</EmptyState> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Joined</th><th>Actions</th></tr></thead>
              <tbody>
                {data.users.map((u) => (
                  <tr key={u.id}>
                    <td data-label="Name"><Link to={`/admin/users/${u.id}`}>{u.name}</Link></td>
                    <td data-label="Email">{u.email}</td>
                    <td data-label="Role"><Chip tone={u.role === 'user' ? 'default' : 'accent'}>{ROLE_LABELS[u.role] || u.role}</Chip></td>
                    <td data-label="Status"><Chip tone={u.status === 'active' ? 'success' : u.status === 'suspended' ? 'warning' : 'danger'}>{u.status}</Chip></td>
                    <td data-label="Joined">{u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}</td>
                    <td data-label="Actions">
                      <Menu label={`Actions for ${u.email}`} items={[
                        { label: 'View details', onSelect: () => navigate(`/admin/users/${u.id}`) },
                        ...(canAct(u) && u.status === 'active' ? [{ label: 'Suspend', onSelect: () => { setForm({ reason: '', until: '' }); setSuspending(u); } }] : []),
                        ...(canAct(u) ? [{ label: 'Force logout', onSelect: () => forceLogout(u), danger: true }] : []),
                      ]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="admin-pager">
              <Btn tone="ghost" disabled={query.page <= 1} onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))}>Previous</Btn>
              <span className="muted">Page {data.pagination.page} of {data.pagination.totalPages}</span>
              <Btn tone="ghost" disabled={!data.pagination.hasMore} onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))}>Next</Btn>
            </div>
          </div>
        )}
      </Card>
      <FormDialog open={Boolean(suspending)} title={`Suspend ${suspending?.email || ''}`} onClose={() => setSuspending(null)} onSubmit={suspend} busy={busy} submitLabel="Suspend user" destructive>
        <label htmlFor="suspend-reason">Reason</label>
        <textarea id="suspend-reason" required value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} maxLength={500} />
        <label htmlFor="suspend-until">Until (optional{actor?.role === 'moderator' ? ', max 7 days' : ''})</label>
        <input id="suspend-until" type="datetime-local" value={form.until} onChange={(e) => setForm((f) => ({ ...f, until: e.target.value }))} />
      </FormDialog>
    </div>
  );
}
