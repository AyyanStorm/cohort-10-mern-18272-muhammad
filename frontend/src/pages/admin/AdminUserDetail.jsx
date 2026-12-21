/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';

import { adminApi } from '../../api/admin.js';
import { Btn, Card, Chip, ErrorState, FormDialog, Skeleton } from '../../components/AdminUi.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getErrorMessage } from '../../utils/errors.js';
import { ROLE_LABELS, canManageUser, hasPermission } from '../../utils/permissions.js';

export default function AdminUserDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user: actor } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState('');
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await adminApi.user(id)); } catch (err) { setError(getErrorMessage(err, 'Could not load this user.')); } finally { setLoading(false); }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const open = (name, initial = {}) => { setForm(initial); setDialog(name); };
  const run = async (fn, success) => {
    setBusy(true);
    try { await fn(); toast.success(success); setDialog(''); await load(); }
    catch (err) { toast.error(getErrorMessage(err, 'Action failed')); }
    finally { setBusy(false); }
  };

  if (loading) return <Card><Skeleton rows={6} /></Card>;
  if (error) return <ErrorState message={error} onRetry={load} />;
  const target = data.user;
  const meta = data.metadata;
  const full = hasPermission(actor?.role, 'users:read_full_metadata');
  const canManage = canManageUser(actor?.role, target.role);
  const canRole = hasPermission(actor?.role, 'users:set_role') && canManage && actor?.id !== target?.id;
  const roleOptions = actor?.role === 'super_admin' ? ['user', 'moderator', 'admin', 'super_admin'] : ['user', 'moderator'];
  const deleted = target.status === 'deleted';

  return (
    <div className="admin-stack">
      <div className="admin-detail-head">
        <div>
          <Link to="/admin/users" className="muted">← Users</Link>
          <h2>{target.name} <span className="muted">{target.email}</span></h2>
          <div className="admin-badges">
            <Chip tone={target.role === 'user' ? 'default' : 'accent'}>{ROLE_LABELS[target.role] || target.role}</Chip>
            <Chip tone={target.status === 'active' ? 'success' : target.status === 'suspended' ? 'warning' : 'danger'}>{target.status}</Chip>
          </div>
        </div>
        <div className="admin-actions">
          {!deleted && canManage && target.status === 'active' && <Btn onClick={() => open('suspend', { reason: '', until: '' })}>Suspend</Btn>}
          {!deleted && hasPermission(actor?.role, 'users:unsuspend') && canManage && target.status === 'suspended' && <Btn onClick={() => run(() => adminApi.unsuspendUser(id), 'User unsuspended')}>Unsuspend</Btn>}
          {hasPermission(actor?.role, 'users:force_logout') && canManage && <Btn onClick={() => setConfirmLogout(true)}>Force logout</Btn>}
          {hasPermission(actor?.role, 'users:force_password_reset') && canManage && !deleted && <Btn onClick={() => run(() => adminApi.forcePasswordReset(id), 'Password reset requested')}>Force password reset</Btn>}
          {hasPermission(actor?.role, 'support_access:request') && canManage && !deleted && actor?.id !== target.id && <Btn onClick={() => navigate(`/admin/support?userId=${id}`)}>Support access</Btn>}
          {hasPermission(actor?.role, 'users:delete') && canManage && !deleted && <Btn tone="danger" onClick={() => open('delete', { email: '', password: '', reason: '' })}>Delete</Btn>}
          {hasPermission(actor?.role, 'users:delete') && canManage && deleted && <Btn onClick={() => run(() => adminApi.restoreUser(id), 'User restored')}>Restore</Btn>}
        </div>
      </div>

      {!full ? <Card><p className="muted">You can see basic account details only. Full metadata requires an admin role.</p></Card> : (
        <>
          <div className="admin-grid admin-grid--stats">
            <div className="card admin-stat"><p className="admin-stat__label">Notes</p><p className="admin-stat__value">{meta.counts.notes}</p></div>
            <div className="card admin-stat"><p className="admin-stat__label">Folders</p><p className="admin-stat__value">{meta.counts.folders}</p></div>
            <div className="card admin-stat"><p className="admin-stat__label">Tags</p><p className="admin-stat__value">{meta.counts.tags}</p></div>
            <div className="card admin-stat"><p className="admin-stat__label">Storage</p><p className="admin-stat__value">{(meta.storageUsedBytes / (1024 * 1024)).toFixed(2)} MB</p></div>
            <div className="card admin-stat"><p className="admin-stat__label">AI today</p><p className="admin-stat__value">{meta.aiCallsToday}</p></div>
            <div className="card admin-stat"><p className="admin-stat__label">AI this month</p><p className="admin-stat__value">{meta.aiCallsThisMonth}</p></div>
            <div className="card admin-stat"><p className="admin-stat__label">Active sessions</p><p className="admin-stat__value">{meta.activeSessions}</p></div>
            <div className="card admin-stat"><p className="admin-stat__label">Share links</p><p className="admin-stat__value">{meta.shareLinks}</p></div>
          </div>
          <Card title="Account metadata">
            <dl className="admin-dl">
              <dt>Last login</dt><dd>{target.lastLoginAt ? new Date(target.lastLoginAt).toLocaleString() : 'Never'}</dd>
              <dt>Suspended until</dt><dd>{target.suspendedUntil ? new Date(target.suspendedUntil).toLocaleString() : '—'}</dd>
              <dt>Suspension reason</dt><dd>{target.suspendedReason || '—'}</dd>
              <dt>Deleted at</dt><dd>{target.deletedAt ? new Date(target.deletedAt).toLocaleString() : '—'}</dd>
            </dl>
          </Card>
          <div className="admin-grid admin-grid--two">
            <Card title="Role" actions={<Btn tone="ghost" disabled={!canRole} onClick={() => open('role', { role: target.role, password: '' })}>Change role</Btn>}>
              <p>{ROLE_LABELS[target.role] || target.role}</p>
              <p className="muted">Role changes revoke all of the user’s active sessions and require your password.</p>
            </Card>
            <Card title="Limits" actions={hasPermission(actor?.role, 'users:set_quota') ? <Btn tone="ghost" onClick={() => open('limits', { ai_daily_limit: target.aiDailyLimit ?? '', storage_limit_mb: target.storageLimitMb ?? '', password: '' })}>Edit limits</Btn> : null}>
              <p>AI daily limit: {target.aiDailyLimit ?? 'Global default'}</p>
              <p>Storage limit: {target.storageLimitMb ? `${target.storageLimitMb} MB` : 'Global default'}</p>
            </Card>
            <Card title="Feature flags" actions={hasPermission(actor?.role, 'users:set_feature_flags') ? <Btn tone="ghost" onClick={() => open('flags', { flags: JSON.stringify(target.featureFlags || {}, null, 2) })}>Edit flags</Btn> : null}>
              <pre className="admin-pre">{JSON.stringify(target.featureFlags || {}, null, 2)}</pre>
            </Card>
            <Card title="Status history">
              {meta.statusHistory?.length ? <ul className="admin-list">{meta.statusHistory.map((h) => <li key={h.id}><span>{h.action}</span><span className="muted">{new Date(h.createdAt).toLocaleString()}</span></li>)}</ul> : <p className="muted">No status changes recorded.</p>}
            </Card>
          </div>
        </>
      )}

      <FormDialog open={dialog === 'role'} title="Change role" onClose={() => setDialog('')} busy={busy} submitLabel="Update role" onSubmit={() => run(() => adminApi.changeRole(id, form), 'Role updated')}>
        <label htmlFor="role-select">New role</label>
        <select id="role-select" value={form.role || ''} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}>{roleOptions.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
        <label htmlFor="role-password">Your password</label>
        <input id="role-password" type="password" autoComplete="current-password" value={form.password || ''} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} required />
      </FormDialog>
      <FormDialog open={dialog === 'suspend'} title="Suspend user" onClose={() => setDialog('')} busy={busy} submitLabel="Suspend" destructive onSubmit={() => run(() => adminApi.suspendUser(id, { reason: form.reason, ...(form.until ? { until: new Date(form.until).toISOString() } : {}) }), 'User suspended')}>
        <label htmlFor="detail-suspend-reason">Reason</label>
        <textarea id="detail-suspend-reason" value={form.reason || ''} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} required maxLength={500} />
        <label htmlFor="detail-suspend-until">Until (optional)</label>
        <input id="detail-suspend-until" type="datetime-local" value={form.until || ''} onChange={(e) => setForm((f) => ({ ...f, until: e.target.value }))} />
      </FormDialog>
      <FormDialog open={dialog === 'limits'} title="Update limits" onClose={() => setDialog('')} busy={busy} submitLabel="Save limits" onSubmit={() => run(() => adminApi.setLimits(id, { ai_daily_limit: form.ai_daily_limit === '' ? null : Number(form.ai_daily_limit), storage_limit_mb: form.storage_limit_mb === '' ? null : Number(form.storage_limit_mb), password: form.password || undefined }), 'Limits updated')}>
        <label htmlFor="limit-ai">AI daily limit (blank = global default)</label>
        <input id="limit-ai" type="number" min="0" value={form.ai_daily_limit ?? ''} onChange={(e) => setForm((f) => ({ ...f, ai_daily_limit: e.target.value }))} />
        <label htmlFor="limit-storage">Storage limit MB (blank = global default)</label>
        <input id="limit-storage" type="number" min="1" value={form.storage_limit_mb ?? ''} onChange={(e) => setForm((f) => ({ ...f, storage_limit_mb: e.target.value }))} />
        <label htmlFor="limit-password">Your password</label>
        <input id="limit-password" type="password" autoComplete="current-password" value={form.password || ''} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
      </FormDialog>
      <FormDialog open={dialog === 'flags'} title="Feature flags" onClose={() => setDialog('')} busy={busy} submitLabel="Save flags" onSubmit={() => {
        let parsed;
        try { parsed = JSON.parse(form.flags || '{}'); } catch { toast.error('Flags must be valid JSON'); return; }
        run(() => adminApi.setFlags(id, { feature_flags: parsed }), 'Feature flags updated');
      }}>
        <label htmlFor="flags-json">Flags JSON</label>
        <textarea id="flags-json" rows={6} value={form.flags || ''} onChange={(e) => setForm((f) => ({ ...f, flags: e.target.value }))} />
      </FormDialog>
      <FormDialog open={dialog === 'delete'} title={`Delete ${target.email}`} onClose={() => setDialog('')} busy={busy} submitLabel="Delete user" destructive onSubmit={() => {
        if (form.email !== target.email) { toast.error('Type the user’s email exactly to confirm'); return; }
        run(() => adminApi.deleteUser(id, { email: form.email, password: form.password, reason: form.reason }), 'User deleted (30 day restore window)');
      }}>
        <p className="muted">The account is soft-deleted immediately and purged permanently after 30 days. Type the email to confirm.</p>
        <label htmlFor="delete-email">User email</label>
        <input id="delete-email" value={form.email || ''} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} required />
        <label htmlFor="delete-password">Your password</label>
        <input id="delete-password" type="password" autoComplete="current-password" value={form.password || ''} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} required />
        <label htmlFor="delete-reason">Reason (optional)</label>
        <textarea id="delete-reason" value={form.reason || ''} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} maxLength={500} />
      </FormDialog>
      <ConfirmDialog open={confirmLogout} title="Force logout" message={`Revoke all active sessions for ${target.email}?`} confirmLabel="Force logout" onCancel={() => setConfirmLogout(false)} onConfirm={() => { setConfirmLogout(false); run(() => adminApi.forceLogout(id), 'User signed out everywhere'); }} />
    </div>
  );
}
