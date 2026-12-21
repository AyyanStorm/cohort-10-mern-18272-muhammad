/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import { adminApi } from '../../api/admin.js';
import { Btn, Card, Chip, EmptyState, ErrorState, FormDialog, Skeleton } from '../../components/AdminUi.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { getErrorMessage } from '../../utils/errors.js';

export default function AdminReports() {
  const [status, setStatus] = useState('open');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState(null);
  const [suspendTarget, setSuspendTarget] = useState(null);
  const [reason, setReason] = useState('');
  const [confirmRevoke, setConfirmRevoke] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { const res = await adminApi.reports({ status: status || undefined, limit: 50 }); setData(res); if (selected && !res.reports.find((r) => r.id === selected.id)) setSelected(null); }
    catch (err) { setError(getErrorMessage(err, 'Could not load reports.')); } finally { setLoading(false); }
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const resolve = async (report, next) => {
    setBusy(true);
    try { await adminApi.resolveReport(report.id, next); toast.success(`Report ${next}`); await load(); }
    catch (err) { toast.error(getErrorMessage(err, 'Could not resolve report')); } finally { setBusy(false); }
  };
  const revoke = async () => {
    setBusy(true);
    try { await adminApi.revokeShare(confirmRevoke.share.id); toast.success('Share link revoked'); setConfirmRevoke(null); await load(); }
    catch (err) { toast.error(getErrorMessage(err, 'Could not revoke link')); } finally { setBusy(false); }
  };
  const suspend = async () => {
    setBusy(true);
    try { await adminApi.suspendUser(suspendTarget.owner.id, { reason }); toast.success('Owner suspended'); setSuspendTarget(null); setReason(''); await load(); }
    catch (err) { toast.error(getErrorMessage(err, 'Could not suspend owner')); } finally { setBusy(false); }
  };

  return (
    <div className="admin-stack">
      <Card title="Reports" actions={<select aria-label="Report status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="open">Open</option><option value="dismissed">Dismissed</option><option value="actioned">Actioned</option><option value="">All</option></select>}>
        {loading ? <Skeleton rows={4} /> : error ? <ErrorState message={error} onRetry={load} /> : !data?.reports?.length ? <EmptyState>No reports in this queue.</EmptyState> : (
          <div className="admin-split">
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Reason</th><th>Note</th><th>Reported by IP hash</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {data.reports.map((r) => (
                    <tr key={r.id} onClick={() => setSelected(r)} className={selected?.id === r.id ? 'admin-row--selected' : ''}>
                      <td data-label="Reason"><Chip tone="warning">{r.reason}</Chip></td>
                      <td data-label="Note">{r.notePreview?.title || 'Deleted note'}</td>
                      <td data-label="Details">{r.details || '—'}</td>
                      <td data-label="Status"><Chip>{r.status}</Chip></td>
                      <td data-label="Actions"><Btn tone="ghost" onClick={(e) => { e.stopPropagation(); setSelected(r); }}>Review</Btn></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {selected && (
              <section className="card admin-report-preview">
                <h3>Review report #{selected.id}</h3>
                <p className="muted">Reason: {selected.reason} · Owner: {selected.owner?.name} ({selected.owner?.email})</p>
                {selected.details && <p><strong>Details:</strong> {selected.details}</p>}
                <h4>Preview of public note</h4>
                <h5>{selected.notePreview?.title || 'Note unavailable'}</h5>
                <div className="admin-preview-body" dangerouslySetInnerHTML={{ __html: selected.notePreview?.content || '<p><em>No content preview</em></p>' }} />
                <div className="admin-actions">
                  {selected.status === 'open' && <Btn onClick={() => resolve(selected, 'dismissed')} disabled={busy}>Dismiss</Btn>}
                  {selected.status === 'open' && <Btn tone="primary" onClick={() => resolve(selected, 'actioned')} disabled={busy}>Mark actioned</Btn>}
                  {selected.share?.active && <Btn tone="danger" onClick={() => setConfirmRevoke(selected)} disabled={busy}>Revoke link</Btn>}
                  {selected.owner && <Btn tone="danger" onClick={() => { setReason('Reported content violation'); setSuspendTarget(selected); }} disabled={busy}>Suspend owner</Btn>}
                </div>
              </section>
            )}
          </div>
        )}
      </Card>
      <FormDialog open={Boolean(suspendTarget)} title={`Suspend ${suspendTarget?.owner?.email || ''}`} onClose={() => setSuspendTarget(null)} onSubmit={suspend} busy={busy} submitLabel="Suspend owner" destructive>
        <label htmlFor="report-suspend-reason">Reason</label>
        <textarea id="report-suspend-reason" value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={500} />
      </FormDialog>
      <ConfirmDialog open={Boolean(confirmRevoke)} title="Revoke share link" message="Anyone with this link will immediately lose access to the shared note." confirmLabel="Revoke link" onCancel={() => setConfirmRevoke(null)} onConfirm={revoke} />
    </div>
  );
}
