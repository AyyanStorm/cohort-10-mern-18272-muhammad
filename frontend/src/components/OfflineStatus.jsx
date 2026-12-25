import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';

import { useOptionalAuth } from '../context/AuthContext.jsx';
import {
  getConflicts,
  getPending,
  subscribeOfflineChange,
} from '../utils/offlineStore.js';
import { resolveConflict, syncPending } from '../utils/offlineSync.js';
import { useEscapeClose } from '../utils/useEscapeClose.js';

function plainText(html) {
  return String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function preview(text, length = 180) {
  const clean = plainText(text);
  if (!clean) return 'No text';
  return clean.length > length ? `${clean.slice(0, length)}…` : clean;
}

function ConflictDialog({ conflicts, onResolve, onClose, busyId }) {
  useEscapeClose(true, onClose);
  return (
    <div
      className="modal-backdrop modal-backdrop--blur"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal card offline-conflicts" role="dialog" aria-modal="true" aria-label="Sync conflicts">
        <div className="modal-header">
          <div>
            <h2>Changes to resolve</h2>
            <p className="muted">
              These notes were changed in another place while you were offline. Pick the copy you want to keep.
            </p>
          </div>
          <button type="button" className="ghost" onClick={onClose}>Close</button>
        </div>
        <div className="offline-conflicts__list">
          {conflicts.map((conflict) => (
            <article key={conflict.id} className="offline-conflicts__item">
              <header>
                <strong>{conflict.local?.title || conflict.server?.title || `Note #${conflict.noteId}`}</strong>
                {conflict.type === 'error' && <span className="offline-badge offline-badge--error">Couldn&apos;t sync</span>}
                {conflict.type === 'update' && <span className="offline-badge">Changed on two devices</span>}
              </header>
              {conflict.type === 'error' ? (
                <p className="offline-conflicts__message">{conflict.message || 'This change could not be saved.'}</p>
              ) : (
                <div className="offline-conflicts__compare">
                  <section>
                    <h3>Your offline copy</h3>
                    <p><strong>{conflict.local?.title || 'Untitled note'}</strong></p>
                    <p className="muted">{preview(conflict.local?.content)}</p>
                  </section>
                  <section>
                    <h3>Server copy</h3>
                    <p><strong>{conflict.server?.title || 'Untitled note'}</strong></p>
                    <p className="muted">{preview(conflict.server?.content)}</p>
                  </section>
                </div>
              )}
              <div className="offline-conflicts__actions">
                {conflict.type === 'error' ? (
                  <>
                    <button type="button" className="ghost" disabled={busyId === conflict.id} onClick={() => onResolve(conflict.id, 'dismiss')}>Dismiss</button>
                    {conflict.server && (
                      <button type="button" className="btn btn--primary" disabled={busyId === conflict.id} onClick={() => onResolve(conflict.id, 'server')}>Use server copy</button>
                    )}
                  </>
                ) : (
                  <>
                    <button type="button" className="btn btn--primary" disabled={busyId === conflict.id} onClick={() => onResolve(conflict.id, 'local')}>
                      {busyId === conflict.id ? 'Saving…' : 'Keep mine'}
                    </button>
                    <button type="button" className="ghost" disabled={busyId === conflict.id} onClick={() => onResolve(conflict.id, 'server')}>Keep server copy</button>
                    <button type="button" className="ghost" disabled={busyId === conflict.id} onClick={() => onResolve(conflict.id, 'both')}>Keep both</button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function OfflineStatus() {
  const auth = useOptionalAuth();
  const user = auth?.user ?? null;
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine !== false,
  );
  const [pending, setPending] = useState([]);
  const [conflicts, setConflicts] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installDismissed, setInstallDismissed] = useState(false);
  const attemptedForUser = useRef(null);
  const uid = user?.id ?? null;

  const refresh = useCallback(() => {
    if (!uid) {
      setPending([]);
      setConflicts([]);
      return;
    }
    setPending(getPending(uid));
    setConflicts(getConflicts(uid));
  }, [uid]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refresh();
  }, [refresh]);

  useEffect(() => subscribeOfflineChange(() => refresh()), [refresh]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const goOnline = () => setOnline(true);
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onBeforeInstall = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      toast.success('MemoSpace installed');
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const runSync = useCallback(async () => {
    if (!uid || syncing) return;
    setSyncing(true);
    try {
      const summary = await syncPending(uid);
      if (summary?.synced > 0) {
        toast.success(`Synced ${summary.synced} offline change${summary.synced === 1 ? '' : 's'}`);
      }
      if (summary?.conflicts > 0) {
        toast.error(`${summary.conflicts} change${summary.conflicts === 1 ? '' : 's'} need attention`);
      }
    } catch {
      toast.error('Could not finish syncing offline changes');
    } finally {
      setSyncing(false);
      refresh();
    }
  }, [refresh, syncing, uid]);

  // Auto-sync once when a user signs in on a connected device, or when the
  // browser transitions from offline back to online.
  useEffect(() => {
    if (!uid || !online) return undefined;
    const isNewUser = attemptedForUser.current !== uid;
    if (!isNewUser && attemptedForUser.current !== 'awaiting-reconnect') return undefined;
    attemptedForUser.current = uid;
    if (getPending(uid).length === 0) return undefined;
    const timer = setTimeout(() => {
      runSync();
    }, 0);
    return () => clearTimeout(timer);
  }, [online, runSync, uid]);

  useEffect(() => {
    if (!online) attemptedForUser.current = 'awaiting-reconnect';
  }, [online]);

  async function handleResolve(conflictId, strategy) {
    if (busyId) return;
    setBusyId(conflictId);
    try {
      const result = await resolveConflict(conflictId, strategy, uid);
      if (result?.strategy === 'stale') {
        toast.error('That note changed again. Review the newer server copy.');
      } else if (strategy === 'both') {
        toast.success('Both copies kept');
      } else {
        toast.success('Conflict resolved');
      }
      refresh();
    } catch (error) {
      toast.error(error?.response?.data?.error?.message || 'Could not resolve that change');
    } finally {
      setBusyId(null);
    }
  }

  async function handleInstall() {
    if (!installPrompt) return;
    try {
      installPrompt.prompt();
      await installPrompt.userChoice;
    } catch {
      // The browser dismissed the install prompt; nothing else to do.
    }
    setInstallPrompt(null);
  }

  const showConflictButton = conflicts.length > 0;
  const showSyncButton = online && pending.length > 0 && !syncing;
  const showBanner = !online || syncing || pending.length > 0 || conflicts.length > 0 || (installPrompt && !installDismissed);

  if (!showBanner) return null;

  let label = null;
  let stateClass = 'offline-pill';
  if (!online) {
    stateClass += ' offline-pill--offline';
    label = pending.length > 0
      ? `Offline · ${pending.length} change${pending.length === 1 ? '' : 's'} saved on this device`
      : 'Offline · showing saved notes';
  } else if (syncing) {
    stateClass += ' offline-pill--syncing';
    label = `Syncing ${pending.length || 1} change${pending.length === 1 ? '' : 's'}…`;
  } else if (pending.length > 0 && conflicts.length === 0) {
    stateClass += ' offline-pill--syncing';
    label = `${pending.length} offline change${pending.length === 1 ? '' : 's'} waiting to sync`;
  } else if (conflicts.length > 0) {
    stateClass += ' offline-pill--conflict';
    label = `${conflicts.length} change${conflicts.length === 1 ? '' : 's'} need${conflicts.length === 1 ? 's' : ''} review`;
  }

  return (
    <>
      <div className="offline-status" role="status" aria-live="polite">
        {label && <span className={stateClass}>{label}</span>}
        {showConflictButton && (
          <button type="button" className="btn btn--primary offline-status__action" onClick={() => setDialogOpen(true)}>
            Resolve {conflicts.length}
          </button>
        )}
        {showSyncButton && (
          <button type="button" className="ghost offline-status__action" onClick={runSync}>Sync now</button>
        )}
        {online && installPrompt && !installDismissed && (
          <span className="offline-install">
            <button type="button" className="ghost offline-status__action" onClick={handleInstall}>Install app</button>
            <button type="button" className="offline-install__dismiss" aria-label="Dismiss install prompt" onClick={() => setInstallDismissed(true)}>×</button>
          </span>
        )}
      </div>
      {dialogOpen && conflicts.length > 0 && (
        <ConflictDialog
          conflicts={conflicts}
          onResolve={handleResolve}
          onClose={() => setDialogOpen(false)}
          busyId={busyId}
        />
      )}
    </>
  );
}
