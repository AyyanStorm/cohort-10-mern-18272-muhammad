/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import { adminApi } from '../../api/admin.js';
import { Btn, Card, EmptyState, ErrorState, Skeleton } from '../../components/AdminUi.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { getErrorMessage } from '../../utils/errors.js';

export default function AdminShares() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setData(await adminApi.shares({ limit: 50 })); } catch (err) { setError(getErrorMessage(err, 'Could not load shares.')); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);
  const revoke = async () => {
    setBusy(true);
    try { await adminApi.revokeShare(confirm.id); toast.success('Share link revoked'); setConfirm(null); await load(); }
    catch (err) { toast.error(getErrorMessage(err, 'Could not revoke share')); } finally { setBusy(false); }
  };
  return (
    <div className="admin-stack">
      <Card title="Active share links">
        {loading ? <Skeleton rows={4} /> : error ? <ErrorState message={error} onRetry={load} /> : !data?.shares?.length ? <EmptyState>No active share links.</EmptyState> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Note</th><th>Owner</th><th>Created</th><th>Views</th><th>Actions</th></tr></thead>
              <tbody>
                {data.shares.map((s) => (
                  <tr key={s.id}>
                    <td data-label="Note">{s.noteTitle || 'Untitled'}</td>
                    <td data-label="Owner">{s.owner.name} <span className="muted">{s.owner.email}</span></td>
                    <td data-label="Created">{new Date(s.createdAt).toLocaleDateString()}</td>
                    <td data-label="Views">{s.views}</td>
                    <td data-label="Actions"><Btn tone="danger" onClick={() => setConfirm(s)}>Revoke</Btn></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <ConfirmDialog open={Boolean(confirm)} title="Revoke share link" message={`Revoke the public link for “${confirm?.noteTitle || 'this note'}”? This cannot be undone.`} confirmLabel="Revoke link" onCancel={() => setConfirm(null)} onConfirm={revoke} />
      {busy && <span className="visually-hidden">Working</span>}
    </div>
  );
}
