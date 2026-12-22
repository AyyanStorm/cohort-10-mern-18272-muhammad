import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';

import { connectIntegration, disconnectIntegration, listIntegrations } from '../api/integrations.js';
import { getErrorMessage } from '../utils/errors.js';

function formatWhen(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString();
}

export default function Integrations() {
  const [searchParams] = useSearchParams();
  const [providers, setProviders] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function refresh() {
    const data = await listIntegrations();
    setProviders(data.providers || []);
  }

  useEffect(() => {
    let active = true;
    listIntegrations()
      .then((data) => {
        if (active) setProviders(data.providers || []);
      })
      .catch((loadError) => {
        if (active) setError(getErrorMessage(loadError, 'Could not load integrations'));
      });
    const connected = searchParams.get('connected');
    const failed = searchParams.get('error');
    if (connected) toast.success(`Connected ${connected.replaceAll('_', ' ')}`);
    if (failed) toast.error(`Connection failed: ${failed.replaceAll('_', ' ')}`);
    return () => {
      active = false;
    };
  }, [searchParams]);

  async function handleConnect(provider) {
    if (busy) return;
    setBusy(true);
    try {
      const data = await connectIntegration(provider.id);
      window.location.assign(data.authUrl);
    } catch (connectError) {
      toast.error(getErrorMessage(connectError, 'Could not start the connection'));
      setBusy(false);
    }
  }

  async function handleDisconnect(provider) {
    if (busy) return;
    setBusy(true);
    try {
      await disconnectIntegration(provider.id);
      await refresh();
      toast.success(`${provider.label} disconnected`);
    } catch (disconnectError) {
      toast.error(getErrorMessage(disconnectError, 'Could not disconnect'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page" style={{ maxWidth: '1100px', margin: '0 auto', padding: '28px 20px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <header>
        <p className="eyebrow">Integrations</p>
        <h1 style={{ margin: '4px 0' }}>Connected apps</h1>
        <p className="muted" style={{ margin: 0 }}>
          Connect external services with OAuth. Tokens are encrypted in the MemoSpace token vault; providers stay disabled until their credentials are configured on the server.
        </p>
      </header>

      {error ? <p className="form-error" role="alert">{error}</p> : null}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
        {providers.map((provider) => (
          <section key={provider.id} style={{ border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'flex-start' }}>
              <div>
                <strong>{provider.label}</strong>
                <div className="muted" style={{ fontSize: '12px' }}>{provider.category} · {provider.authType}</div>
              </div>
              <span className="muted" style={{ fontSize: '11px', textTransform: 'uppercase' }}>
                {provider.connection ? 'Connected' : provider.configured ? 'Ready' : 'Needs credentials'}
              </span>
            </div>
            {provider.connection ? (
              <div style={{ fontSize: '13px' }}>
                Connected {provider.connection.accountLabel ? `as ${provider.connection.accountLabel}` : ''} {provider.connection.connectedAt ? `· ${formatWhen(provider.connection.connectedAt)}` : ''}
              </div>
            ) : null}
            {!provider.configured ? (
              <div className="muted" style={{ fontSize: '12px', wordBreak: 'break-word' }}>
                Add {provider.requiredEnv.join(' + ')} to the server environment to enable{provider.authType === 'oauth2' ? ' OAuth' : ''}.
              </div>
            ) : null}
            {provider.connection ? (
              <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleDisconnect(provider)}>Disconnect</button>
            ) : provider.authType === 'oauth2' ? (
              <button type="button" className="btn btn--primary" disabled={busy || !provider.configured} onClick={() => handleConnect(provider)}>
                {provider.configured ? `Connect ${provider.label}` : 'Credentials required'}
              </button>
            ) : (
              <span className="muted" style={{ fontSize: '12px' }}>Inbound webhook/Zapier-style setup activates once the provider credentials are configured.</span>
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
