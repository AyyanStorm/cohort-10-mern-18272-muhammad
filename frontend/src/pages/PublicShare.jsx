import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { getPublicShare, reportPublicShare, unlockPublicShare } from '../api/public.js';
import { getErrorMessage } from '../utils/errors.js';

const REASONS = [
  ['spam', 'Spam'],
  ['abuse', 'Abuse or harassment'],
  ['copyright', 'Copyright'],
  ['privacy', 'Privacy'],
  ['misinformation', 'Misinformation'],
  ['other', 'Other'],
];

export default function PublicShare() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [needsPassword, setNeedsPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [unlocking, setUnlocking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('spam');
  const [details, setDetails] = useState('');
  const [reportStatus, setReportStatus] = useState('');

  useEffect(() => {
    let active = true;
    getPublicShare(token)
      .then((res) => {
        if (!active) return;
        setData(res.data.data);
      })
      .catch((err) => {
        if (!active) return;
        if (err?.response?.data?.error?.code === 'SHARE_PASSWORD_REQUIRED') {
          setNeedsPassword(true);
          return;
        }
        setError(getErrorMessage(err, 'This share link is unavailable.'));
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  async function handleUnlock(event) {
    event.preventDefault();
    setUnlocking(true);
    setError('');
    try {
      const res = await unlockPublicShare(token, password);
      setData(res.data.data);
      setNeedsPassword(false);
    } catch (err) {
      setError(getErrorMessage(err, 'Incorrect password.'));
    } finally {
      setUnlocking(false);
    }
  }

  const submitReport = async (event) => {
    event.preventDefault();
    setReporting(true);
    setReportStatus('');
    try {
      await reportPublicShare(token, { reason, details });
      setReportStatus('Thanks — the report has been submitted for review.');
      setDetails('');
    } catch (err) {
      setReportStatus(getErrorMessage(err, 'Could not submit the report.'));
    } finally {
      setReporting(false);
    }
  };

  if (loading) return <main style={{ padding: '48px 20px', color: 'var(--text-primary, var(--fg))' }}>Loading shared item…</main>;
  if (needsPassword) {
    return (
      <main style={{ maxWidth: 480, margin: '0 auto', padding: '48px 20px', color: 'var(--text-primary, var(--fg))' }}>
        <form className="card" onSubmit={handleUnlock} style={{ display: 'grid', gap: 12 }}>
          <h1>Password protected</h1>
          <p className="muted">Enter the password to view this shared item.</p>
          <label htmlFor="share-password">Password</label>
          <input id="share-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <button type="submit" disabled={unlocking}>{unlocking ? 'Unlocking…' : 'Unlock'}</button>
          {error && <p role="alert" className="alert">{error}</p>}
        </form>
      </main>
    );
  }
  if (error || !data) return <main style={{ padding: '48px 20px', color: 'var(--text-primary, var(--fg))' }}><h1>Share link unavailable</h1><p role="alert">{error || 'This link is no longer active.'}</p></main>;

  const { share, note, resource } = data;
  const sharedNotes = resource?.notes ?? [];

  return (
    <main style={{ maxWidth: 820, margin: '0 auto', padding: '40px 20px', color: 'var(--text-primary, var(--fg))' }}>
      <article style={{ background: 'var(--surface-card, var(--surface))', border: '1px solid var(--border-primary, var(--border))', borderRadius: 16, padding: 28 }}>
        <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: 0 }}>
          Shared by {note?.author?.name || resource?.author?.name || 'MemoSpace user'} · {share?.views ?? 0} views
        </p>
        {note ? (
          <>
            <h1 style={{ marginTop: 8 }}>{note.title || 'Untitled note'}</h1>
            <div style={{ lineHeight: 1.65 }} dangerouslySetInnerHTML={{ __html: note.content || '<p><em>This note is empty.</em></p>' }} />
          </>
        ) : (
          <>
            <h1 style={{ marginTop: 8 }}>{resource?.name || share?.resourceName || 'Shared folder'}</h1>
            <p className="muted">{sharedNotes.length} shared note{sharedNotes.length === 1 ? '' : 's'}</p>
            {sharedNotes.length === 0 && <p><em>This shared folder is empty.</em></p>}
            {sharedNotes.map((item) => (
              <section key={item.id} style={{ borderTop: '1px solid var(--border-subtle, var(--border))', paddingTop: 18, marginTop: 18 }}>
                <h2 style={{ fontSize: 20, marginTop: 0 }}>{item.title || 'Untitled note'}</h2>
                <div style={{ lineHeight: 1.65 }} dangerouslySetInnerHTML={{ __html: item.content || '<p><em>This note is empty.</em></p>' }} />
              </section>
            ))}
          </>
        )}
      </article>
      <section style={{ marginTop: 20, background: 'var(--surface-card, var(--surface))', border: '1px solid var(--border-subtle)', borderRadius: 14, padding: 20 }}>
        <button type="button" onClick={() => setReporting((v) => !v)} style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent-primary, var(--accent))', cursor: 'pointer', textDecoration: 'underline' }} aria-expanded={reporting}>
          Report this note
        </button>
        {reporting && (
          <form onSubmit={submitReport} style={{ marginTop: 14, display: 'grid', gap: 10 }}>
            <label htmlFor="report-reason" style={{ marginTop: 0, textTransform: 'none', letterSpacing: 'normal' }}>Reason</label>
            <select id="report-reason" value={reason} onChange={(e) => setReason(e.target.value)}>
              {REASONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <label htmlFor="report-details" style={{ marginTop: 0, textTransform: 'none', letterSpacing: 'normal' }}>Details (optional)</label>
            <textarea id="report-details" rows={3} maxLength={2000} value={details} onChange={(e) => setDetails(e.target.value)} />
            <button type="submit" disabled={reporting}>{reporting ? 'Submitting…' : 'Submit report'}</button>
            {reportStatus && <p role="status" style={{ margin: 0 }}>{reportStatus}</p>}
          </form>
        )}
      </section>
      <p style={{ marginTop: 18, fontSize: 13 }}><Link to="/login">Open MemoSpace</Link></p>
    </main>
  );
}
