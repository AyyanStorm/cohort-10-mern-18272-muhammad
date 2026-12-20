import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';

import { adminApi } from '../../api/admin.js';
import { Btn, Card, EmptyState, ErrorState, Skeleton } from '../../components/AdminUi.jsx';
import { getErrorMessage } from '../../utils/errors.js';

function countdown(expiresAt, now) {
  const ms = Math.max(0, new Date(expiresAt).getTime() - now);
  const total = Math.floor(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export default function AdminSupport() {
  const [params] = useSearchParams();
  const [targetId, setTargetId] = useState(params.get('userId') || '');
  const [reason, setReason] = useState('');
  const [password, setPassword] = useState('');
  const [grant, setGrant] = useState(null);
  const [notes, setNotes] = useState([]);
  const [selectedNote, setSelectedNote] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [nowTick, setNowTick] = useState(0);

  useEffect(() => {
    if (!grant) return undefined;
    const update = () => setNowTick(Date.now());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [grant]);

  const request = async (event) => {
    event.preventDefault();
    setLoading(true); setError(''); setNotes([]); setSelectedNote(null);
    try {
      const res = await adminApi.requestSupport(targetId, { reason, password });
      setGrant(res.grant); setPassword(''); toast.success('Support access granted for 30 minutes');
    } catch (err) { setError(getErrorMessage(err, 'Could not request support access.')); } finally { setLoading(false); }
  };
  const loadNotes = useCallback(async () => {
    if (!grant) return;
    setLoading(true); setError('');
    try { const res = await adminApi.supportNotes(targetId); setNotes(res.notes); setGrant(res.grant); }
    catch (err) { setError(getErrorMessage(err, 'Could not load notes.')); } finally { setLoading(false); }
  }, [grant, targetId]);
  const openNote = async (note) => {
    setLoading(true); setError('');
    try { const res = await adminApi.supportNote(targetId, note.id); setSelectedNote(res.note); }
    catch (err) { setError(getErrorMessage(err, 'Could not open note.')); } finally { setLoading(false); }
  };
  const revoke = async () => {
    try { await adminApi.revokeSupport(grant.id); setGrant(null); setNotes([]); setSelectedNote(null); toast.success('Support access revoked'); }
    catch (err) { toast.error(getErrorMessage(err, 'Could not revoke access')); }
  };
  const expired = Boolean(grant && nowTick > 0 && new Date(grant.expiresAt).getTime() <= nowTick);

  return (
    <div className="admin-stack">
      {grant && (
        <div className={`admin-support-bar${expired ? ' admin-support-bar--expired' : ''}`} role="status" aria-live="polite">
          <strong>{expired ? 'Support access expired' : `Support access: expires in ${countdown(grant.expiresAt, nowTick || new Date(grant.grantedAt).getTime())}`}</strong>
          <span className="muted">Read-only · target user #{targetId}</span>
          {!expired && <Btn tone="ghost" onClick={revoke}>Revoke now</Btn>}
        </div>
      )}
      <Card title="Break-glass support access">
        <p className="muted">Request temporary read-only access to a user’s notes for support. The user is notified with your reason; access expires after 30 minutes.</p>
        <form className="admin-form" onSubmit={request}>
          <label htmlFor="support-user-id">Target user ID</label>
          <input id="support-user-id" value={targetId} onChange={(e) => setTargetId(e.target.value)} required />
          <label htmlFor="support-reason">Reason (at least 20 characters)</label>
          <textarea id="support-reason" minLength={20} maxLength={1000} required value={reason} onChange={(e) => setReason(e.target.value)} />
          <label htmlFor="support-password">Your password</label>
          <input id="support-password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          <div className="modal-actions"><Btn tone="primary" type="submit" disabled={loading}>{loading ? 'Requesting…' : 'Request support access'}</Btn></div>
        </form>
      </Card>
      {error && <ErrorState message={error} />}
      {grant && (
        <Card title="User notes (read-only)" actions={<Btn tone="ghost" onClick={loadNotes} disabled={expired || loading}>Load notes</Btn>}>
          {loading ? <Skeleton rows={3} /> : !notes.length ? <EmptyState>No notes loaded yet, or this user has no notes.</EmptyState> : (
            <ul className="admin-list">
              {notes.map((n) => <li key={n.id}><button type="button" className="admin-link-button" onClick={() => openNote(n)}>{n.title || 'Untitled note'}</button><span className="muted">{new Date(n.updatedAt).toLocaleDateString()}</span></li>)}
            </ul>
          )}
        </Card>
      )}
      {selectedNote && (
        <Card title={`Read-only: ${selectedNote.title || 'Untitled note'}`}>
          <div className="admin-preview-body" dangerouslySetInnerHTML={{ __html: selectedNote.content || '<p><em>Empty note</em></p>' }} />
          <p className="muted">This viewer is read-only. Editing and deleting are unavailable by design.</p>
        </Card>
      )}
    </div>
  );
}
