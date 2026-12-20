import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import { adminApi } from '../../api/admin.js';
import { Btn, Card, ErrorState, Skeleton, EmptyState } from '../../components/AdminUi.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getErrorMessage } from '../../utils/errors.js';
import { hasPermission } from '../../utils/permissions.js';

export default function AdminAudit() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ actor: '', action: '', target: '', from: '', to: '', page: 1 });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(null);
  const load = useCallback(async () => {
    setLoading(true); setError('');
    const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== '' && v !== undefined));
    try { setData(await adminApi.auditLogs(params)); } catch (err) { setError(getErrorMessage(err, 'Could not load audit log.')); } finally { setLoading(false); }
  }, [filters]);
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  const exportCsv = async () => {
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([k, v]) => k !== 'page' && v !== '' && v !== undefined));
      const res = await adminApi.exportAuditLogs(params);
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a'); a.href = url; a.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); URL.revokeObjectURL(url);
    } catch (err) { toast.error(getErrorMessage(err, 'Could not export audit log')); }
  };
  return (
    <div className="admin-stack">
      <Card title="Audit log" actions={hasPermission(user?.role, 'auditlog:export') ? <Btn onClick={exportCsv}>Export CSV</Btn> : null}>
        <div className="admin-filters">
          <input aria-label="Filter by actor id" placeholder="Actor ID" value={filters.actor} onChange={(e) => setFilters((f) => ({ ...f, actor: e.target.value, page: 1 }))} />
          <input aria-label="Filter by action" placeholder="Action (e.g. user.suspended)" value={filters.action} onChange={(e) => setFilters((f) => ({ ...f, action: e.target.value, page: 1 }))} />
          <input aria-label="Filter by target" placeholder="Target ID" value={filters.target} onChange={(e) => setFilters((f) => ({ ...f, target: e.target.value, page: 1 }))} />
          <input aria-label="From date" type="date" value={filters.from} onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value, page: 1 }))} />
          <input aria-label="To date" type="date" value={filters.to} onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value, page: 1 }))} />
        </div>
        {loading ? <Skeleton rows={5} /> : error ? <ErrorState message={error} onRetry={load} /> : !data?.logs?.length ? <EmptyState>No audit entries match these filters.</EmptyState> : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th></th></tr></thead>
              <tbody>
                {data.logs.map((log) => (
                  <tr key={log.id} onClick={() => setExpanded(expanded === log.id ? null : log.id)} className="admin-row--clickable">
                    <td data-label="When">{new Date(log.createdAt).toLocaleString()}</td>
                    <td data-label="Actor">#{log.actorId ?? 'system'} <span className="muted">{log.actorRole || ''}</span></td>
                    <td data-label="Action">{log.action}</td>
                    <td data-label="Target">{log.targetType} #{log.targetId}</td>
                    <td data-label="Details"><button type="button" className="admin-link-button" onClick={(e) => { e.stopPropagation(); setExpanded(expanded === log.id ? null : log.id); }}>{expanded === log.id ? 'Hide details' : 'Show details'}</button></td>
                  </tr>
                ))}
                {expanded && data.logs.filter((l) => l.id === expanded).map((log) => (
                  <tr key={`meta-${log.id}`} className="admin-audit-meta-row"><td colSpan={5} data-label="Metadata"><pre className="admin-pre">{JSON.stringify(log.metadata || {}, null, 2)}</pre><p className="muted">IP: {log.ip || '—'} · UA: {log.userAgent || '—'}</p></td></tr>
                ))}
              </tbody>
            </table>
            <div className="admin-pager">
              <Btn tone="ghost" disabled={filters.page <= 1} onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}>Previous</Btn>
              <span className="muted">Page {data.pagination.page} of {data.pagination.totalPages}</span>
              <Btn tone="ghost" disabled={!data.pagination.hasMore} onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}>Next</Btn>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
