import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { getPublicShare, reportPublicShare } from '../api/public.js';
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
  const [note, setNote] = useState(null);
  const [share, setShare] = useState(null);
  const [error, setError] = useState('');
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
        setNote(res.data.data.note);
        setShare(res.data.data.share);
      })
      .catch((err) => { if (active) setError(getErrorMessage(err, 'This share link is unavailable.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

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

  if (loading) return <main style={{ padding: '48px 20px', color: 'var(--text-primary, var(--fg))' }}>Loading shared note…</main>;
  if (error || !note) return <main style={{ padding: '48px 20px', color: 'var(--text-primary, var(--fg))' }}><h1>Share link unavailable</h1><p role="alert">{error || 'This link is no longer active.'}</p></main>;

  return (
    <main style={{ maxWidth: 820, margin: '0 auto', padding: '40px 20px', color: 'var(--text-primary, var(--fg))' }}>
      <article style={{ background: 'var(--surface-card, var(--surface))', border: '1px solid var(--border-primary, var(--border))', borderRadius: 16, padding: 28 }}>
        <p style={{ color: 'var(--text-muted)', fontSize: 13, margin: 0 }}>Shared by {note.author?.name || 'MemoSpace user'} · {share?.views ?? 0} views</p>
        <h1 style={{ marginTop: 8 }}>{note.title || 'Untitled note'}</h1>
        <div style={{ lineHeight: 1.65 }} dangerouslySetInnerHTML={{ __html: note.content || '<p><em>This note is empty.</em></p>' }} />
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
