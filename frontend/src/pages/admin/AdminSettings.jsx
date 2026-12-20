/* eslint-disable react-hooks/set-state-in-effect */
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import { adminApi } from '../../api/admin.js';
import { Btn, Card, ErrorState, Skeleton } from '../../components/AdminUi.jsx';
import Forbidden from '../Forbidden.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getErrorMessage } from '../../utils/errors.js';
import { hasPermission } from '../../utils/permissions.js';

export default function AdminSettings() {
  const { user } = useAuth();
  const [settings, setSettings] = useState(null);
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const allowed = hasPermission(user?.role, 'settings:manage');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setSettings(await adminApi.settings()); } catch (err) { setError(getErrorMessage(err, 'Could not load settings.')); } finally { setLoading(false); }
  }, []);
  useEffect(() => { if (allowed) load(); }, [allowed, load]);
  if (!allowed) return <Forbidden />;
  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    try { const res = await adminApi.updateSettings({ ...settings, password }); setSettings(res.settings); setPassword(''); toast.success('Settings saved'); }
    catch (err) { toast.error(getErrorMessage(err, 'Could not save settings')); } finally { setSaving(false); }
  };
  const set = (key, value) => setSettings((s) => ({ ...s, [key]: value }));
  return (
    <div className="admin-stack">
      <Card title="Global settings">
        {loading ? <Skeleton rows={5} /> : error ? <ErrorState message={error} onRetry={load} /> : (
          <form className="admin-form" onSubmit={submit}>
            <label className="admin-check"><input type="checkbox" checked={!!settings.registration_open} onChange={(e) => set('registration_open', e.target.checked)} /> Registration open</label>
            <p className="muted">When closed, new signups are rejected with a clear message.</p>
            <label className="admin-check"><input type="checkbox" checked={!!settings.ai_global_enabled} onChange={(e) => set('ai_global_enabled', e.target.checked)} /> Global AI enabled</label>
            <p className="muted">Kill switch for every AI endpoint.</p>
            <label htmlFor="default-ai-limit">Default AI daily limit per user</label>
            <input id="default-ai-limit" type="number" min="0" max="100000" value={settings.default_ai_daily_limit ?? 50} onChange={(e) => set('default_ai_daily_limit', Number(e.target.value))} />
            <label className="admin-check"><input type="checkbox" checked={!!settings.maintenance_mode} onChange={(e) => set('maintenance_mode', e.target.checked)} /> Maintenance mode</label>
            <p className="muted">Blocks non-admin API writes with 503 and shows a non-dismissible banner.</p>
            <label className="admin-check"><input type="checkbox" checked={!!settings.support_access_disabled} onChange={(e) => set('support_access_disabled', e.target.checked)} /> Disable support access globally</label>
            <label htmlFor="settings-password">Your password (required to save)</label>
            <input id="settings-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <div className="modal-actions"><Btn tone="primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save settings'}</Btn></div>
          </form>
        )}
      </Card>
    </div>
  );
}
