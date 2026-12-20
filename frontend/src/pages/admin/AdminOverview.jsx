/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from 'react';

import { adminApi } from '../../api/admin.js';
import { Card, Chip, ErrorState, Skeleton } from '../../components/AdminUi.jsx';
import { getErrorMessage } from '../../utils/errors.js';

function Sparkline({ points, label }) {
  const values = (points || []).map((p) => Number(p.count || 0));
  const max = Math.max(1, ...values);
  const coords = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${34 - (v / max) * 30}`).join(' ');
  return <svg viewBox="0 0 100 36" role="img" aria-label={label} className="admin-sparkline" preserveAspectRatio="none"><polyline fill="none" stroke="var(--accent-primary)" strokeWidth="2" points={coords || '0,34 100,34'} /></svg>;
}

function StatCard({ label, value, series, hint }) {
  return (
    <div className="card admin-stat">
      <p className="admin-stat__label">{label}</p>
      <p className="admin-stat__value">{value}</p>
      {series && <Sparkline points={series} label={`${label} over the last 30 days`} />}
      {hint && <p className="muted admin-stat__hint">{hint}</p>}
    </div>
  );
}

export default function AdminOverview() {
  const [stats, setStats] = useState(null);
  const [jobs, setJobs] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [s, j] = await Promise.all([adminApi.stats(), adminApi.jobs({ limit: 5 })]);
      setStats(s); setJobs(j);
    } catch (err) { setError(getErrorMessage(err, 'Could not load admin stats.')); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (loading) return <Card><Skeleton rows={5} /></Card>;
  if (error) return <ErrorState message={error} onRetry={load} />;
  const queue = jobs?.queue || stats.jobs;
  const totalAi = (stats.aiCallsPerDay || []).reduce((sum, p) => sum + p.count, 0);
  return (
    <div className="admin-stack">
      <div className="admin-grid admin-grid--stats">
        <StatCard label="Total notes" value={stats.totalNotes} hint="Active notes across all users" />
        <StatCard label="Signups (30d)" value={(stats.signupsPerDay || []).reduce((s, p) => s + p.count, 0)} series={stats.signupsPerDay} />
        <StatCard label="Daily active users" value={stats.dau} hint={`${stats.wau} weekly active`} />
        <StatCard label="Storage used" value={`${(stats.storageBytes / (1024 * 1024)).toFixed(1)} MB`} />
        <StatCard label="AI calls (30d)" value={totalAi} series={stats.aiCallsPerDay} hint={`${(stats.aiFailuresPerDay || []).reduce((s, p) => s + p.count, 0)} failures`} />
        <StatCard label="Error rate" value={`${stats.errorRate}%`} hint="Failed jobs / all jobs" />
      </div>
      <Card title="Queue health">
        <div className="admin-badges">
          {Object.entries(queue || {}).map(([status, count]) => <Chip key={status} tone={status === 'failed' ? 'danger' : status === 'done' ? 'success' : 'default'}>{status}: {count}</Chip>)}
        </div>
        {jobs?.jobs?.length ? (
          <ul className="admin-list">{jobs.jobs.map((job) => <li key={job.id}><span>#{job.id} {job.type}</span><span className="muted">{job.status} · attempts {job.attempts}</span></li>)}</ul>
        ) : <p className="muted">No failed jobs.</p>}
      </Card>
    </div>
  );
}
