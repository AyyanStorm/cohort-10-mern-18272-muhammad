import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import {
  createApiKey,
  createWebhook,
  listApiKeys,
  listDeliveries,
  listWebhooks,
  removeWebhook,
  revokeApiKey,
  rotateApiKey,
  rotateWebhookSecret,
} from '../api/developer.js';
import { getErrorMessage } from '../utils/errors.js';

const ALL_SCOPES = ['profile:read', 'notes:read', 'notes:write', 'tasks:read', 'tasks:write'];
const ALL_EVENTS = ['note.created', 'note.updated', 'note.deleted', 'task.created', 'task.updated', 'task.deleted'];

function formatWhen(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

export default function Developer() {
  const [keys, setKeys] = useState([]);
  const [webhooks, setWebhooks] = useState([]);
  const [keyName, setKeyName] = useState('');
  const [scopes, setScopes] = useState(['notes:read']);
  const [newKey, setNewKey] = useState(null);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [events, setEvents] = useState(['note.created']);
  const [newSecret, setNewSecret] = useState(null);
  const [deliveries, setDeliveries] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function refresh() {
    const [keyData, hookData] = await Promise.all([listApiKeys(), listWebhooks()]);
    setKeys(keyData.apiKeys || []);
    setWebhooks(hookData.subscriptions || []);
  }

  useEffect(() => {
    let active = true;
    Promise.all([listApiKeys(), listWebhooks()])
      .then(([keyData, hookData]) => {
        if (!active) return;
        setKeys(keyData.apiKeys || []);
        setWebhooks(hookData.subscriptions || []);
      })
      .catch((loadError) => {
        if (active) setError(getErrorMessage(loadError, 'Could not load developer settings'));
      });
    return () => {
      active = false;
    };
  }, []);

  function toggle(list, setList, value) {
    setList(list.includes(value) ? list.filter((item) => item !== value) : [...list, value]);
  }

  async function handleCreateKey(event) {
    event.preventDefault();
    if (!keyName.trim() || scopes.length === 0 || busy) return;
    setBusy(true);
    try {
      const data = await createApiKey({ name: keyName.trim(), scopes });
      setNewKey(data.key);
      setKeyName('');
      await refresh();
      toast.success('API key created');
    } catch (createError) {
      toast.error(getErrorMessage(createError, 'Could not create the API key'));
    } finally {
      setBusy(false);
    }
  }

  async function handleKeyAction(action, id) {
    if (busy) return;
    setBusy(true);
    try {
      if (action === 'revoke') {
        await revokeApiKey(id);
        toast.success('API key revoked');
      } else {
        const data = await rotateApiKey(id);
        setNewKey(data.key);
        toast.success('API key rotated');
      }
      await refresh();
    } catch (actionError) {
      toast.error(getErrorMessage(actionError, 'Could not update the API key'));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateWebhook(event) {
    event.preventDefault();
    if (!webhookUrl.trim() || events.length === 0 || busy) return;
    setBusy(true);
    try {
      const data = await createWebhook({ url: webhookUrl.trim(), events });
      setNewSecret(data.subscription.secret);
      setWebhookUrl('');
      await refresh();
      toast.success('Webhook subscription created');
    } catch (createError) {
      toast.error(getErrorMessage(createError, 'Could not create the webhook'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveWebhook(id) {
    if (busy) return;
    setBusy(true);
    try {
      await removeWebhook(id);
      await refresh();
    } catch (removeError) {
      toast.error(getErrorMessage(removeError, 'Could not delete the webhook'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRotateSecret(id) {
    if (busy) return;
    setBusy(true);
    try {
      const data = await rotateWebhookSecret(id);
      setNewSecret(data.subscription.secret);
      await refresh();
    } catch (rotateError) {
      toast.error(getErrorMessage(rotateError, 'Could not rotate the secret'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeliveries(id) {
    try {
      const data = await listDeliveries(id);
      setDeliveries((current) => ({ ...current, [id]: data.deliveries || [] }));
    } catch (loadError) {
      toast.error(getErrorMessage(loadError, 'Could not load deliveries'));
    }
  }

  return (
    <main className="page" style={{ maxWidth: '1100px', margin: '0 auto', padding: '28px 20px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <header>
        <p className="eyebrow">Developer</p>
        <h1 style={{ margin: '4px 0' }}>API keys &amp; webhooks</h1>
        <p className="muted" style={{ margin: 0 }}>Use scoped keys with the versioned public API at <code>/api/v1</code>. Keys are stored as hashes and shown once.</p>
      </header>

      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {newKey ? (
        <div style={{ border: '1px solid var(--accent-primary)', borderRadius: '10px', padding: '12px', background: 'var(--accent-subtle)' }}>
          <strong>Copy your API key now — it will not be shown again:</strong>
          <div style={{ marginTop: '6px', wordBreak: 'break-all', fontFamily: 'monospace' }}>{newKey}</div>
          <button type="button" className="btn btn--ghost" style={{ marginTop: '8px' }} onClick={() => setNewKey(null)}>Dismiss</button>
        </div>
      ) : null}

      <section style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h2 style={{ margin: 0, fontSize: '18px' }}>API keys</h2>
        <form onSubmit={handleCreateKey} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input aria-label="API key name" placeholder="Key name (e.g. CI sync)" value={keyName} onChange={(event) => setKeyName(event.target.value)} style={{ flex: '1 1 240px' }} />
            <button type="submit" className="btn btn--primary" disabled={busy || !keyName.trim() || scopes.length === 0}>Create key</button>
          </div>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            {ALL_SCOPES.map((scope) => (
              <label key={scope} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
                <input type="checkbox" checked={scopes.includes(scope)} onChange={() => toggle(scopes, setScopes, scope)} />
                {scope}
              </label>
            ))}
          </div>
        </form>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {keys.length === 0 ? <p className="muted">No API keys yet.</p> : null}
          {keys.map((key) => (
            <div key={key.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'center', flexWrap: 'wrap', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '10px' }}>
              <div>
                <strong>{key.name}</strong> <span className="muted">· {key.prefix}…</span>
                <div className="muted" style={{ fontSize: '12px' }}>{key.scopes.join(', ')} · last used {formatWhen(key.lastUsedAt)} {key.revokedAt ? `· revoked ${formatWhen(key.revokedAt)}` : ''}</div>
              </div>
              {!key.revokedAt ? (
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleKeyAction('rotate', key.id)}>Rotate</button>
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleKeyAction('revoke', key.id)}>Revoke</button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>

      <section style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <h2 style={{ margin: 0, fontSize: '18px' }}>Webhooks</h2>
        {newSecret ? (
          <div style={{ border: '1px solid var(--accent-primary)', borderRadius: '10px', padding: '12px', background: 'var(--accent-subtle)' }}>
            <strong>Signing secret (store it safely):</strong>
            <div style={{ marginTop: '6px', wordBreak: 'break-all', fontFamily: 'monospace' }}>{newSecret}</div>
            <button type="button" className="btn btn--ghost" style={{ marginTop: '8px' }} onClick={() => setNewSecret(null)}>Dismiss</button>
          </div>
        ) : null}
        <form onSubmit={handleCreateWebhook} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input aria-label="Webhook URL" placeholder="https://example.com/hooks/memospace" value={webhookUrl} onChange={(event) => setWebhookUrl(event.target.value)} style={{ flex: '1 1 300px' }} />
            <button type="submit" className="btn btn--primary" disabled={busy || !webhookUrl.trim() || events.length === 0}>Add webhook</button>
          </div>
          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
            {ALL_EVENTS.map((eventName) => (
              <label key={eventName} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
                <input type="checkbox" checked={events.includes(eventName)} onChange={() => toggle(events, setEvents, eventName)} />
                {eventName}
              </label>
            ))}
          </div>
        </form>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {webhooks.length === 0 ? <p className="muted">No webhook subscriptions yet.</p> : null}
          {webhooks.map((hook) => (
            <div key={hook.id} style={{ border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
                <div>
                  <strong style={{ wordBreak: 'break-all' }}>{hook.url}</strong>
                  <div className="muted" style={{ fontSize: '12px' }}>{hook.events.join(', ')} · last triggered {formatWhen(hook.lastTriggeredAt)}</div>
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleDeliveries(hook.id)}>Deliveries</button>
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleRotateSecret(hook.id)}>Rotate secret</button>
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleRemoveWebhook(hook.id)}>Delete</button>
                </div>
              </div>
              {deliveries[hook.id] ? (
                <div style={{ fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {deliveries[hook.id].length === 0 ? <span className="muted">No deliveries yet.</span> : deliveries[hook.id].map((delivery) => (
                    <span key={delivery.id}>{delivery.event} · {delivery.status} · attempts {delivery.attempts} {delivery.statusCode ? `· HTTP ${delivery.statusCode}` : ''}</span>
                  ))}
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
