import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import {
  disableTwoFactorRequest,
  enableTwoFactorRequest,
  getTwoFactorStatusRequest,
  regenerateBackupCodesRequest,
  setupTwoFactorRequest,
} from '../api/auth.js';
import { getErrorMessage } from '../utils/errors.js';
import { CloseIcon } from './Icons.jsx';
import Modal from './Modal.jsx';

function groupSecret(secret) {
  return String(secret || '').replace(/(.{4})/g, '$1 ').trim();
}

export default function TwoFactorCard() {
  const [status, setStatus] = useState({ enabled: false, backupCodesRemaining: 0, loading: true });
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState('overview');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [setupData, setSetupData] = useState(null);
  const [backupCodes, setBackupCodes] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const data = await getTwoFactorStatusRequest();
      setStatus({ enabled: Boolean(data.enabled), backupCodesRemaining: data.backupCodesRemaining ?? 0, loading: false });
    } catch {
      setStatus((current) => ({ ...current, loading: false, unavailable: true }));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  function openDialog() {
    setStage('overview');
    setPassword('');
    setCode('');
    setSetupData(null);
    setBackupCodes([]);
    setError('');
    setOpen(true);
  }

  function closeDialog() {
    if (busy) return;
    setOpen(false);
  }

  async function handleStartSetup(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await setupTwoFactorRequest({ password });
      setSetupData(data);
      setCode('');
      setStage('setup');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not start two-factor setup'));
    } finally {
      setBusy(false);
    }
  }

  async function handleEnable(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await enableTwoFactorRequest({ code: code.trim() });
      setBackupCodes(data.backupCodes || []);
      setStage('codes');
      await refresh();
      toast.success('Two-factor authentication turned on');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not verify that code'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await disableTwoFactorRequest({ password, code: code.trim() });
      await refresh();
      setOpen(false);
      toast.success('Two-factor authentication turned off');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not turn off two-factor authentication'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRegenerate(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const data = await regenerateBackupCodesRequest({ password, code: code.trim() });
      setBackupCodes(data.backupCodes || []);
      setStage('codes');
      await refresh();
      toast.success('New backup codes generated');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not generate new backup codes'));
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyCodes() {
    try {
      await navigator.clipboard.writeText(backupCodes.join('\n'));
      toast.success('Backup codes copied');
    } catch {
      toast.error('Could not copy automatically — select and copy the codes instead');
    }
  }

  const summary = status.loading
    ? 'Checking status…'
    : status.unavailable
      ? 'Status unavailable right now'
      : status.enabled
        ? `On · ${status.backupCodesRemaining} backup ${status.backupCodesRemaining === 1 ? 'code' : 'codes'} left`
        : 'Off';

  return (
    <>
      <section
        className="card profile-card profile-card--two-factor"
        aria-labelledby="two-factor-heading"
      >
        <div>
          <h2 id="two-factor-heading">Two-factor authentication</h2>
          <p className="muted">{summary}</p>
        </div>
        <button type="button" className="ghost" onClick={openDialog}>
          {status.enabled ? 'Manage 2FA' : 'Set up 2FA'}
        </button>
      </section>

      <Modal
        open={open}
        titleId="two-factor-dialog-title"
        onClose={closeDialog}
        initialFocusSelector="#two-factor-password"
        className="profile-dialog"
      >
        <div className="profile-dialog__header">
          <div>
            <h2 id="two-factor-dialog-title">Two-factor authentication</h2>
            <p className="muted">
              Add a code from your authenticator app when you log in with your password.
            </p>
          </div>
          <button
            type="button"
            className="profile-dialog__close"
            aria-label="Close two-factor dialog"
            onClick={closeDialog}
          >
            <CloseIcon />
          </button>
        </div>

        {stage === 'codes' && (
          <div className="two-factor-codes">
            <p>
              Save these backup codes somewhere safe. Each one can be used once if you lose access
              to your authenticator app. They will not be shown again.
            </p>
            <ul className="two-factor-codes__list">
              {backupCodes.map((backupCode) => (
                <li key={backupCode}>{backupCode}</li>
              ))}
            </ul>
            <div className="two-factor-actions">
              <button type="button" className="ghost" onClick={handleCopyCodes}>
                Copy codes
              </button>
              <button type="button" onClick={() => setOpen(false)}>
                I&apos;ve saved these codes
              </button>
            </div>
          </div>
        )}

        {stage === 'setup' && setupData && (
          <form onSubmit={handleEnable} noValidate className="two-factor-form">
            <p>
              Add this key to your authenticator app, then enter the 6-digit code it shows.
            </p>
            <div className="two-factor-secret">
              <code>{groupSecret(setupData.secret)}</code>
            </div>
            <p className="muted">
              <a href={setupData.otpauthUri}>Open in authenticator app</a>
            </p>
            <label htmlFor="two-factor-enable-code">Code from your app</label>
            <input
              id="two-factor-enable-code"
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              required
            />
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            <div className="two-factor-actions">
              <button type="button" className="ghost" onClick={() => setStage('overview')} disabled={busy}>
                Back
              </button>
              <button type="submit" disabled={busy || code.trim().length < 6}>
                {busy ? 'Verifying…' : 'Turn on 2FA'}
              </button>
            </div>
          </form>
        )}

        {stage === 'overview' && !status.enabled && (
          <form onSubmit={handleStartSetup} noValidate className="two-factor-form">
            <p>
              Enter your current password to get a setup key for your authenticator app.
            </p>
            <label htmlFor="two-factor-password">Current password</label>
            <input
              id="two-factor-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            <div className="two-factor-actions">
              <button type="button" className="ghost" onClick={closeDialog} disabled={busy}>
                Cancel
              </button>
              <button type="submit" disabled={busy || !password}>
                {busy ? 'Checking…' : 'Continue'}
              </button>
            </div>
          </form>
        )}

        {stage === 'overview' && status.enabled && (
          <div className="two-factor-form">
            <p>
              Two-factor authentication is on. You have {status.backupCodesRemaining} unused backup{' '}
              {status.backupCodesRemaining === 1 ? 'code' : 'codes'}.
            </p>
            <div className="two-factor-actions two-factor-actions--stack">
              <button type="button" className="ghost" onClick={() => setStage('regenerate')}>
                Generate new backup codes
              </button>
              <button type="button" className="ghost" onClick={() => setStage('disable')}>
                Turn off two-factor authentication
              </button>
            </div>
          </div>
        )}

        {(stage === 'disable' || stage === 'regenerate') && (
          <form
            onSubmit={stage === 'disable' ? handleDisable : handleRegenerate}
            noValidate
            className="two-factor-form"
          >
            <p>
              {stage === 'disable'
                ? 'Confirm your password and a current authenticator or backup code to turn off 2FA.'
                : 'Confirm your password and a current authenticator or backup code to replace your old backup codes.'}
            </p>
            <label htmlFor="two-factor-confirm-password">Current password</label>
            <input
              id="two-factor-confirm-password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <label htmlFor="two-factor-confirm-code">Authenticator or backup code</label>
            <input
              id="two-factor-confirm-code"
              name="code"
              type="text"
              autoComplete="one-time-code"
              placeholder="123456 or backup code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              required
            />
            {error && (
              <p className="alert" role="alert">
                {error}
              </p>
            )}
            <div className="two-factor-actions">
              <button type="button" className="ghost" onClick={() => setStage('overview')} disabled={busy}>
                Back
              </button>
              <button type="submit" disabled={busy || !password || !code.trim()}>
                {busy
                  ? 'Checking…'
                  : stage === 'disable'
                    ? 'Turn off 2FA'
                    : 'Generate codes'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
