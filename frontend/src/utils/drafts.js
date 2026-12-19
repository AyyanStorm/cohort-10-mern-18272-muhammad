/**
 * Per-device crash-recovery drafts. Existing notes are keyed by their globally
 * unique note id in localStorage; a brand-new note uses sessionStorage so a
 * draft from one browser session cannot leak into another account's tab.
 */
const PREFIX = 'memospace:draft:v1';

function storageKey(noteId) {
  return noteId ? `${PREFIX}:note:${noteId}` : `${PREFIX}:new`;
}

function storageFor(noteId) {
  if (typeof window === 'undefined') return null;
  try {
    return noteId ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function draftKey(noteId) {
  return storageKey(noteId);
}

export function readDraft(noteId) {
  const storage = storageFor(noteId);
  if (!storage) return null;
  try {
    const raw = storage.getItem(storageKey(noteId));
    if (!raw) return null;
    const draft = JSON.parse(raw);
    if (!draft || typeof draft.content !== 'string') return null;
    return {
      title: typeof draft.title === 'string' ? draft.title : '',
      content: draft.content,
      folder: typeof draft.folder === 'string' ? draft.folder : '',
      updatedAt: draft.updatedAt || null,
    };
  } catch {
    return null;
  }
}

export function writeDraft(noteId, { title, content, folder }) {
  const storage = storageFor(noteId);
  if (!storage) return false;
  try {
    storage.setItem(
      storageKey(noteId),
      JSON.stringify({
        title: String(title ?? ''),
        content: String(content ?? ''),
        folder: String(folder ?? ''),
        updatedAt: new Date().toISOString(),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(noteId) {
  const storage = storageFor(noteId);
  if (!storage) return;
  try {
    storage.removeItem(storageKey(noteId));
  } catch {
    // Storage may be unavailable (private mode/quota); nothing else to do.
  }
}
