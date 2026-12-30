// Local offline cache for notes and queued changes.
// Everything is scoped by the signed-in user id so one account's cached notes
// can never be read after another account signs in on the same device.

const PREFIX = 'memospace.offline.v1.';
const USER_KEY = `${PREFIX}user`;
const LOGOUT_FENCE_KEY = 'memospace.session.loggedOut.v1';
const CHANGE_EVENT = 'memospace:offline-change';

function storage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
  } catch {
    // Storage may be blocked (private mode / embedded webview); callers degrade gracefully.
  }
  return null;
}

function readJson(key, fallback) {
  const store = storage();
  if (!store) return fallback;
  try {
    const raw = store.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  const store = storage();
  if (!store) return false;
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function removeKey(key) {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

const notesKey = (uid) => `${PREFIX}notes.${uid}`;
const pendingKey = (uid) => `${PREFIX}pending.${uid}`;
const conflictsKey = (uid) => `${PREFIX}conflicts.${uid}`;

export function notifyOfflineChange(detail = {}) {
  if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
  try {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail }));
  } catch {
    // CustomEvent may be missing in very old test environments.
  }
}

export function subscribeOfflineChange(handler) {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return () => {};
  const listener = (event) => handler(event?.detail ?? {});
  window.addEventListener(CHANGE_EVENT, listener);
  return () => window.removeEventListener(CHANGE_EVENT, listener);
}

export function getCachedUser() {
  return readJson(USER_KEY, null);
}

export function cacheUser(user) {
  if (!user || !user.id) return;
  writeJson(USER_KEY, user);
}

// Explicit-logout fence: when logging out while offline cannot reach the
// server, remember the logout so a cache snapshot is never auto-restored on
// the next launch. Kept outside PREFIX so clearOfflineData() preserves it.
export function isExplicitlyLoggedOut() {
  const store = storage();
  if (!store) return false;
  try {
    return store.getItem(LOGOUT_FENCE_KEY) === '1';
  } catch {
    return false;
  }
}

export function markExplicitLogout() {
  const store = storage();
  if (!store) return;
  try {
    store.setItem(LOGOUT_FENCE_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

export function clearExplicitLogout() {
  removeKey(LOGOUT_FENCE_KEY);
}

export function clearOfflineData() {
  removeKey(USER_KEY);
  const store = storage();
  if (!store) return;
  try {
    const keys = [];
    for (let index = 0; index < store.length; index += 1) {
      const key = store.key(index);
      if (key && key.startsWith(PREFIX)) keys.push(key);
    }
    keys.forEach((key) => store.removeItem(key));
  } catch {
    // ignore storage errors
  }
  notifyOfflineChange();
}

export function activeUserId() {
  const user = getCachedUser();
  return user?.id ?? null;
}

export function getCachedNotes(uid) {
  if (!uid) return [];
  const notes = readJson(notesKey(uid), []);
  return Array.isArray(notes) ? notes : [];
}

export function getCachedNote(uid, noteId) {
  return getCachedNotes(uid).find((note) => String(note.id) === String(noteId)) ?? null;
}

function saveCachedNotes(uid, notes) {
  writeJson(notesKey(uid), notes);
}

function hasPendingChangeFor(uid, noteId) {
  return getPending(uid).some((op) => {
    if (op.type === 'create') return String(op.localId) === String(noteId);
    return String(op.noteId) === String(noteId);
  });
}

// Store a server copy in the cache unless the user has local queued edits for
// that note; those must stay on screen until sync resolves them.
export function cacheNoteFromServer(uid, note) {
  if (!uid || !note || note.id === undefined || note.id === null) return;
  if (hasPendingChangeFor(uid, note.id)) return;
  const notes = getCachedNotes(uid);
  const index = notes.findIndex((item) => String(item.id) === String(note.id));
  const entry = { ...note, _offline: false, _serverUpdatedAt: note.updated_at };
  if (index >= 0) notes[index] = { ...notes[index], ...entry };
  else notes.push(entry);
  saveCachedNotes(uid, notes);
}

export function cacheNotesFromServer(uid, incoming) {
  if (!uid || !Array.isArray(incoming)) return;
  for (const note of incoming) cacheNoteFromServer(uid, note);
}

// Forceful cache write (used for local edits, new local notes and conflict
// resolution). Keeps _serverUpdatedAt so conflict detection still has the last
// server timestamp as its base.
export function cacheLocalNote(uid, note, { keepServerBase = true } = {}) {
  if (!uid || !note || note.id === undefined || note.id === null) return;
  const notes = getCachedNotes(uid);
  const index = notes.findIndex((item) => String(item.id) === String(note.id));
  const existing = index >= 0 ? notes[index] : null;
  const entry = {
    ...existing,
    ...note,
    _serverUpdatedAt: keepServerBase
      ? existing?._serverUpdatedAt ?? existing?.updated_at ?? note._serverUpdatedAt ?? null
      : note.updated_at,
  };
  if (index >= 0) notes[index] = entry;
  else notes.push(entry);
  saveCachedNotes(uid, notes);
}

export function removeCachedNote(uid, noteId) {
  if (!uid) return;
  const notes = getCachedNotes(uid).filter((note) => String(note.id) !== String(noteId));
  saveCachedNotes(uid, notes);
}

export function getPending(uid) {
  if (!uid) return [];
  const pending = readJson(pendingKey(uid), []);
  return Array.isArray(pending) ? pending : [];
}

function savePending(uid, pending) {
  writeJson(pendingKey(uid), pending);
}

export function opId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function localNoteId() {
  return `local-${opId()}`;
}

export function queueCreate(uid, localNote, payload) {
  const pending = getPending(uid);
  pending.push({
    id: opId(),
    type: 'create',
    localId: String(localNote.id),
    payload,
    queuedAt: new Date().toISOString(),
  });
  savePending(uid, pending);
  notifyOfflineChange({ type: 'queued' });
}

export function queueUpdate(uid, noteId, payload, baseUpdatedAt) {
  const pending = getPending(uid);
  const createOp = pending.find((op) => op.type === 'create' && String(op.localId) === String(noteId));
  if (createOp) {
    createOp.payload = { ...createOp.payload, ...payload };
  } else {
    const updateOp = pending.find((op) => op.type === 'update' && String(op.noteId) === String(noteId));
    if (updateOp) {
      updateOp.payload = { ...updateOp.payload, ...payload };
    } else {
      pending.push({
        id: opId(),
        type: 'update',
        noteId: String(noteId),
        payload,
        baseUpdatedAt: baseUpdatedAt ?? null,
        queuedAt: new Date().toISOString(),
      });
    }
  }
  savePending(uid, pending);
  notifyOfflineChange({ type: 'queued' });
}

export function queueDelete(uid, noteId, baseUpdatedAt) {
  let pending = getPending(uid);
  const isLocalCreate = pending.some((op) => op.type === 'create' && String(op.localId) === String(noteId));
  if (isLocalCreate) {
    pending = pending.filter((op) => !(op.type === 'create' && String(op.localId) === String(noteId)));
    savePending(uid, pending);
    notifyOfflineChange({ type: 'queued' });
    return;
  }
  pending = pending.filter((op) => !(op.type === 'update' && String(op.noteId) === String(noteId)));
  pending.push({
    id: opId(),
    type: 'delete',
    noteId: String(noteId),
    baseUpdatedAt: baseUpdatedAt ?? null,
    queuedAt: new Date().toISOString(),
  });
  savePending(uid, pending);
  notifyOfflineChange({ type: 'queued' });
}

export function removePendingOp(uid, id) {
  const pending = getPending(uid).filter((op) => op.id !== id);
  savePending(uid, pending);
}

export function dropPendingForNote(uid, noteId) {
  const pending = getPending(uid).filter((op) => {
    if (op.type === 'create') return String(op.localId) !== String(noteId);
    return String(op.noteId) !== String(noteId);
  });
  savePending(uid, pending);
}

// When a locally-created note gets a real server id, rewrite any cache entry
// and queued-op references from the temporary id to the new one.
export function replaceLocalNoteId(uid, localId, serverNote) {
  const notes = getCachedNotes(uid).filter((note) => String(note.id) !== String(localId));
  notes.push({ ...serverNote, _serverUpdatedAt: serverNote.updated_at });
  saveCachedNotes(uid, notes);
}

export function getConflicts(uid) {
  if (!uid) return [];
  const conflicts = readJson(conflictsKey(uid), []);
  return Array.isArray(conflicts) ? conflicts : [];
}

export function saveConflicts(uid, conflicts) {
  writeJson(conflictsKey(uid), conflicts);
  notifyOfflineChange({ type: 'conflicts' });
}

export function addConflict(uid, conflict) {
  const conflicts = getConflicts(uid).filter((item) => item.id !== conflict.id);
  conflicts.push(conflict);
  saveConflicts(uid, conflicts);
}

export function removeConflict(uid, conflictId) {
  saveConflicts(uid, getConflicts(uid).filter((item) => item.id !== conflictId));
}

export function offlineSnapshot(uid) {
  return {
    pending: getPending(uid),
    conflicts: getConflicts(uid),
    notes: getCachedNotes(uid),
  };
}

export const OFFLINE_EVENT = CHANGE_EVENT;
