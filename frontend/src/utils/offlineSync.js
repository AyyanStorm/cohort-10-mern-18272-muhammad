import apiClient from '../api/client.js';
import {
  activeUserId,
  addConflict,
  cacheLocalNote,
  cacheNoteFromServer,
  getCachedNote,
  getConflicts,
  getPending,
  notifyOfflineChange,
  removeCachedNote,
  removeConflict,
  removePendingOp,
  replaceLocalNoteId,
  saveConflicts,
} from './offlineStore.js';

let activeSync = null;

export function isNetworkError(error) {
  if (!error) return false;
  if (error.code === 'ERR_NETWORK' || error.code === 'ECONNABORTED') return true;
  return !error.response;
}

function canSync() {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  return true;
}

function conflictFromUpdate(uid, op, serverNote) {
  const cached = getCachedNote(uid, op.noteId) || {};
  return {
    id: `conflict-${op.id}`,
    type: 'update',
    noteId: op.noteId,
    local: {
      title: op.payload.title ?? cached.title ?? '',
      content: op.payload.content ?? cached.content ?? '',
      folder: op.payload.folder ?? cached.folder ?? cached.category ?? '',
    },
    localPayload: op.payload,
    server: {
      id: serverNote.id,
      title: serverNote.title ?? '',
      content: serverNote.content ?? '',
      folder: serverNote.folder ?? serverNote.category ?? '',
      updated_at: serverNote.updated_at,
    },
    baseUpdatedAt: op.baseUpdatedAt,
    queuedAt: op.queuedAt,
  };
}

async function syncOne(uid, op, summary) {
  if (op.type === 'create') {
    const response = await apiClient.post('/notes', op.payload);
    const note = response.data.data.note;
    replaceLocalNoteId(uid, op.localId, note);
    removePendingOp(uid, op.id);
    summary.synced += 1;
    return true;
  }
  if (op.type === 'update') {
    const payload = { ...op.payload };
    if (op.baseUpdatedAt) payload.expectedUpdatedAt = op.baseUpdatedAt;
    try {
      const response = await apiClient.put(`/notes/${op.noteId}`, payload);
      const note = response.data.data.note;
      removePendingOp(uid, op.id);
      cacheNoteFromServer(uid, note);
      summary.synced += 1;
      return true;
    } catch (error) {
      const status = error?.response?.status;
      const code = error?.response?.data?.error?.code;
      if (status === 409 && code === 'NOTE_CONFLICT') {
        const current = error.response.data.error.details?.current;
        addConflict(uid, conflictFromUpdate(uid, op, current || {}));
        removePendingOp(uid, op.id);
        summary.conflicts += 1;
        return true;
      }
      if (status === 401) {
        summary.stopped = true;
        summary.reason = 'unauthorized';
        return false;
      }
      if (isNetworkError(error) || status >= 500) {
        summary.stopped = true;
        summary.reason = 'network';
        return false;
      }
      // Validation / lock / permission errors cannot succeed on retry. Surface
      // them as a conflict so the user can keep the server copy or discard it.
      addConflict(uid, {
        id: `conflict-${op.id}`,
        type: 'error',
        noteId: op.noteId,
        message: error?.response?.data?.error?.message || 'This change could not be synced',
        local: {
          title: op.payload.title ?? '',
          content: op.payload.content ?? '',
          folder: op.payload.folder ?? '',
        },
        localPayload: op.payload,
        server: null,
        queuedAt: op.queuedAt,
      });
      removePendingOp(uid, op.id);
      summary.conflicts += 1;
      return true;
    }
  }
  if (op.type === 'delete') {
    try {
      await apiClient.delete(`/notes/${op.noteId}`);
    } catch (error) {
      const status = error?.response?.status;
      if (status === 401) {
        summary.stopped = true;
        summary.reason = 'unauthorized';
        return false;
      }
      if (isNetworkError(error) || status >= 500) {
        summary.stopped = true;
        summary.reason = 'network';
        return false;
      }
      if (status !== 404 && status !== 400) {
        summary.stopped = true;
        summary.reason = 'failed';
        return false;
      }
    }
    removePendingOp(uid, op.id);
    removeCachedNote(uid, op.noteId);
    summary.synced += 1;
    return true;
  }
  removePendingOp(uid, op.id);
  return true;
}

export async function syncPending(uidArg = null) {
  if (activeSync) return activeSync;
  if (!canSync()) {
    const uid = uidArg ?? activeUserId();
    return { synced: 0, conflicts: 0, remaining: getPending(uid).length, stopped: true, reason: 'offline' };
  }
  const uid = uidArg ?? activeUserId();
  if (!uid) return { synced: 0, conflicts: 0, remaining: 0, stopped: true, reason: 'no-user' };

  activeSync = (async () => {
    const summary = { synced: 0, conflicts: 0, remaining: 0, stopped: false, reason: null };
    notifyOfflineChange({ type: 'sync-start' });
    const pending = getPending(uid);
    for (const op of pending) {
      try {
        const ok = await syncOne(uid, op, summary);
        if (!ok) break;
      } catch (error) {
        if (isNetworkError(error)) {
          summary.stopped = true;
          summary.reason = 'network';
          break;
        }
        summary.stopped = true;
        summary.reason = 'failed';
        break;
      }
    }
    summary.remaining = getPending(uid).length;
    notifyOfflineChange({ type: 'sync-done', summary });
    return summary;
  })();

  try {
    return await activeSync;
  } finally {
    activeSync = null;
  }
}

export async function resolveConflict(conflictId, strategy, uidArg = null) {
  const uid = uidArg ?? activeUserId();
  const conflict = getConflicts(uid).find((item) => item.id === conflictId);
  if (!conflict) return null;

  if (strategy === 'server') {
    removeConflict(uid, conflictId);
    if (conflict.server) cacheNoteFromServer(uid, conflict.server);
    notifyOfflineChange({ type: 'resolved' });
    return { strategy };
  }

  if (strategy === 'both') {
    const title = conflict.local?.title || 'Untitled note';
    const response = await apiClient.post('/notes', {
      title: `${title} (offline copy)`,
      content: conflict.local?.content || '',
      folder: conflict.local?.folder || '',
    });
    const note = response.data.data.note;
    removeConflict(uid, conflictId);
    cacheNoteFromServer(uid, note);
    notifyOfflineChange({ type: 'resolved' });
    return { strategy, note };
  }

  if (strategy === 'dismiss') {
    removeConflict(uid, conflictId);
    if (conflict.type === 'error' && conflict.server) cacheNoteFromServer(uid, conflict.server);
    notifyOfflineChange({ type: 'resolved' });
    return { strategy };
  }

  if (strategy === 'local') {
    if (conflict.type === 'error' || !conflict.server) {
      throw new Error('This change cannot be saved to the server, only dismissed or replaced with the server copy');
    }
    const payload = { ...(conflict.localPayload || {}) };
    delete payload.expectedUpdatedAt;
    payload.expectedUpdatedAt = conflict.server.updated_at;
    try {
      const response = await apiClient.put(`/notes/${conflict.noteId}`, payload);
      const note = response.data.data.note;
      removeConflict(uid, conflictId);
      cacheNoteFromServer(uid, note);
      notifyOfflineChange({ type: 'resolved' });
      return { strategy, note };
    } catch (error) {
      if (error?.response?.status === 409) {
        const current = error.response.data.error.details?.current;
        if (current) {
          conflict.server = {
            id: current.id,
            title: current.title ?? '',
            content: current.content ?? '',
            updated_at: current.updated_at,
          };
          conflict.baseUpdatedAt = current.updated_at;
          saveConflicts(uid, getConflicts(uid));
          return { strategy: 'stale', conflict };
        }
      }
      throw error;
    }
  }

  if (strategy === 'delete') {
    await apiClient.delete(`/notes/${conflict.noteId}`);
    removeConflict(uid, conflictId);
    removeCachedNote(uid, conflict.noteId);
    notifyOfflineChange({ type: 'resolved' });
    return { strategy };
  }

  return null;
}

export function saveLocalNoteCandidate(uid, note) {
  cacheLocalNote(uid, note);
  notifyOfflineChange({ type: 'queued' });
}
