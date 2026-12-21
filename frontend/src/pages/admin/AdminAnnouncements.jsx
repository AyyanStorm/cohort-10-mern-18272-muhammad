/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import { adminApi } from '../../api/admin.js';
import { Btn, Card, Chip, EmptyState, ErrorState, FormDialog, Skeleton } from '../../components/AdminUi.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { getErrorMessage } from '../../utils/errors.js';

const emptyForm = { message: '', type: 'info', startsAt: '', endsAt: '', active: true };

export default function AdminAnnouncements() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await adminApi.announcements({ limit: 50 })); } catch (err) { setError(getErrorMessage(err, 'Could not load announcements.')); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const openCreate = () => { setForm(emptyForm); setDialog('create'); };
  const openEdit = (a) => { setForm({ message: a.message, type: a.type, startsAt: a.startsAt ? a.startsAt.slice(0, 16) : '', endsAt: a.endsAt ? a.endsAt.slice(0, 16) : '', active: a.active }); setDialog(a); };
  const submit = async () => {
    setBusy(true);
    try {
      const payload = { message: form.message, type: form.type, active: form.active, startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null, endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null };
      if (dialog === 'create') await adminApi.createAnnouncement(payload); else await adminApi.updateAnnouncement(dialog.id, payload);
      toast.success(dialog === 'create' ? 'Announcement created' : 'Announcement updated'); setDialog(null); await load();
    } catch (err) { toast.error(getErrorMessage(err, 'Could not save announcement')); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await adminApi.deleteAnnouncement(confirmDelete.id); toast.success('Announcement deleted'); setConfirmDelete(null); await load(); }
    catch (err) { toast.error(getErrorMessage(err, 'Could not delete announcement')); } finally { setBusy(false); }
  };
  return (
    <div className="admin-stack">
      <Card title="Announcements" actions={<Btn tone="primary" onClick={openCreate}>New announcement</Btn>}>
        {loading ? <Skeleton rows={4} /> : error ? <ErrorState message={error} onRetry={load} /> : !data?.announcements?.length ? <EmptyState>No announcements yet. Create one to show a banner to all signed-in users.</EmptyState> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Message</th><th>Type</th><th>Window</th><th>Active</th><th>Actions</th></tr></thead>
              <tbody>
                {data.announcements.map((a) => (
                  <tr key={a.id}>
                    <td data-label="Message">{a.message}</td>
                    <td data-label="Type"><Chip tone={a.type === 'warning' ? 'warning' : a.type === 'maintenance' ? 'danger' : 'default'}>{a.type}</Chip></td>
                    <td data-label="Window">{a.startsAt ? new Date(a.startsAt).toLocaleString() : 'Now'} → {a.endsAt ? new Date(a.endsAt).toLocaleString() : 'No end'}</td>
                    <td data-label="Active"><Chip tone={a.active ? 'success' : 'default'}>{a.active ? 'Active' : 'Inactive'}</Chip></td>
                    <td data-label="Actions"><div className="admin-inline-actions"><Btn tone="ghost" onClick={() => openEdit(a)}>Edit</Btn><Btn tone="danger" onClick={() => setConfirmDelete(a)}>Delete</Btn></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <FormDialog open={Boolean(dialog)} title={dialog === 'create' ? 'New announcement' : 'Edit announcement'} onClose={() => setDialog(null)} onSubmit={submit} busy={busy}>
        <label htmlFor="announcement-message">Message</label>
        <textarea id="announcement-message" required maxLength={1000} value={form.message} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} />
        <label htmlFor="announcement-type">Type</label>
        <select id="announcement-type" value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}><option value="info">Info</option><option value="warning">Warning</option><option value="maintenance">Maintenance</option></select>
        <label htmlFor="announcement-start">Starts at (optional)</label>
        <input id="announcement-start" type="datetime-local" value={form.startsAt} onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))} />
        <label htmlFor="announcement-end">Ends at (optional)</label>
        <input id="announcement-end" type="datetime-local" value={form.endsAt} onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))} />
        <label className="admin-check"><input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} /> Active</label>
      </FormDialog>
      <ConfirmDialog open={Boolean(confirmDelete)} title="Delete announcement" message="This removes the announcement for everyone. Continue?" confirmLabel="Delete" onCancel={() => setConfirmDelete(null)} onConfirm={remove} />
    </div>
  );
}
