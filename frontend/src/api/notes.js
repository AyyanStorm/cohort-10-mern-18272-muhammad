import apiClient from './client.js';
import { isNetworkError } from '../utils/offlineSync.js';
import {
  activeUserId,
  cacheLocalNote,
  cacheNoteFromServer,
  cacheNotesFromServer,
  dropPendingForNote,
  getCachedNote,
  getCachedNotes,
  getPending,
  localNoteId,
  notifyOfflineChange,
  queueCreate,
  queueDelete,
  queueUpdate,
  removeCachedNote,
} from '../utils/offlineStore.js';

function cacheIfPossible(note) {
  const uid = activeUserId();
  if (uid) cacheNoteFromServer(uid, note);
  return note;
}

function offlineListNotes(uid, params = {}) {
  const search = String(params.search || '').trim().toLowerCase();
  const view = params.view || 'all';
  const sort = params.sort || 'newest';
  const page = Number(params.page) > 0 ? Number(params.page) : 1;
  const limit = Number(params.limit) > 0 ? Number(params.limit) : 20;
  let notes = getCachedNotes(uid).filter((note) => {
    if (view === 'trash') return Boolean(note.deleted_at);
    if (note.deleted_at) return false;
    if (view === 'archive') return Boolean(note.archived_at);
    if (note.archived_at) return false;
    if (view === 'pinned') return Boolean(note.pinned);
    if (view === 'favorites') return Boolean(note.favorite);
    return true;
  });
  if (search) {
    notes = notes.filter((note) =>
      `${note.title || ''} ${String(note.content || '').replace(/<[^>]*>/g, ' ')}`
        .toLowerCase()
        .includes(search),
    );
  }
  notes = [...notes].sort((a, b) => {
    if (sort === 'title' || sort === 'title_desc') {
      const cmp = String(a.title || '').localeCompare(String(b.title || ''));
      return sort === 'title_desc' ? -cmp : cmp;
    }
    if (sort === 'oldest') return new Date(a.updated_at || 0) - new Date(b.updated_at || 0);
    if (sort === 'newest') return new Date(b.created_at || 0) - new Date(a.created_at || 0);
    return new Date(b.updated_at || 0) - new Date(a.updated_at || 0);
  });
  const total = notes.length;
  const start = (page - 1) * limit;
  const sliced = notes.slice(start, start + limit);
  const hasMore = start + limit < total;
  return {
    notes: sliced,
    total,
    hasMore,
    fuzzy: false,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      hasMore,
    },
  };
}

export async function listNotes(params = {}) {
  const uid = activeUserId();
  try {
    const response = await apiClient.get('/notes', { params });
    const data = response.data.data;
    if (uid) {
      cacheNotesFromServer(uid, data.notes ?? []);
      const pending = getPending(uid);
      const localCreates = pending
        .filter((op) => op.type === 'create')
        .map((op) => getCachedNote(uid, op.localId))
        .filter(Boolean);
      if (localCreates.length && !params.page) {
        const seen = new Set((data.notes ?? []).map((note) => String(note.id)));
        const extra = localCreates.filter((note) => !seen.has(String(note.id)));
        if (extra.length) return { ...data, notes: [...extra, ...(data.notes ?? [])], total: (data.total ?? 0) + extra.length };
      }
    }
    return data;
  } catch (error) {
    if (!isNetworkError(error) || !uid) throw error;
    return offlineListNotes(uid, params);
  }
}

export async function getNote(id) {
  const uid = activeUserId();
  try {
    const response = await apiClient.get(`/notes/${id}`);
    const note = response.data.data.note;
    cacheIfPossible(note);
    return note;
  } catch (error) {
    if (!isNetworkError(error) || !uid) throw error;
    const cached = getCachedNote(uid, id);
    if (cached) return cached;
    throw error;
  }
}

export async function createNote(payload) {
  const uid = activeUserId();
  try {
    const response = await apiClient.post('/notes', payload);
    const note = response.data.data.note;
    cacheIfPossible(note);
    return note;
  } catch (error) {
    if (!isNetworkError(error) || !uid) throw error;
    const now = new Date().toISOString();
    const localNote = {
      id: localNoteId(),
      title: payload.title || '',
      content: payload.content || '',
      folder: payload.folder || payload.category || '',
      category: payload.category || payload.folder || '',
      pinned: Boolean(payload.pinned),
      favorite: Boolean(payload.favorite),
      created_at: now,
      updated_at: now,
      _offline: true,
      _serverUpdatedAt: null,
    };
    cacheLocalNote(uid, localNote, { keepServerBase: false });
    queueCreate(uid, localNote, payload);
    return localNote;
  }
}

export async function updateNote(id, payload) {
  const uid = activeUserId();
  try {
    const response = await apiClient.put(`/notes/${id}`, payload);
    const note = response.data.data.note;
    if (uid) {
      dropPendingForNote(uid, id);
      cacheNoteFromServer(uid, note);
    }
    return note;
  } catch (error) {
    if (!isNetworkError(error) || !uid) throw error;
    const cached = getCachedNote(uid, id);
    if (!cached) throw error;
    const now = new Date().toISOString();
    const baseUpdatedAt = cached._serverUpdatedAt || cached.updated_at || null;
    const queuedPayload = { ...payload };
    delete queuedPayload.expectedUpdatedAt;
    const merged = {
      ...cached,
      ...queuedPayload,
      folder: payload.folder ?? payload.category ?? cached.folder ?? cached.category ?? '',
      updated_at: now,
      _offline: true,
    };
    cacheLocalNote(uid, merged);
    queueUpdate(uid, id, queuedPayload, baseUpdatedAt);
    return merged;
  }
}

export async function deleteNote(id) {
  const uid = activeUserId();
  try {
    await apiClient.delete(`/notes/${id}`);
    if (uid) {
      dropPendingForNote(uid, id);
      removeCachedNote(uid, id);
    }
  } catch (error) {
    if (!isNetworkError(error) || !uid) throw error;
    const cached = getCachedNote(uid, id);
    const baseUpdatedAt = cached?._serverUpdatedAt || cached?.updated_at || null;
    removeCachedNote(uid, id);
    queueDelete(uid, id, baseUpdatedAt);
    notifyOfflineChange({ type: 'queued' });
  }
}

export async function bulkNotes({ ids, action, folderId }) {
  const payload = { ids, action };
  if (action === 'move') payload.folderId = folderId ?? null;
  const response = await apiClient.post('/notes/bulk', payload);
  return response.data.data;
}

export async function reorderNotes(ids) {
  const response = await apiClient.post('/notes/reorder', { ids });
  return response.data.data;
}

export async function restoreNote(id) {
  const response = await apiClient.post(`/notes/${id}/restore`);
  return response.data.data.note;
}

export async function duplicateNote(id) {
  const response = await apiClient.post(`/notes/${id}/duplicate`);
  return response.data.data.note;
}

export async function listNoteVersions(id) {
  const response = await apiClient.get(`/notes/${id}/versions`);
  return response.data.data.versions;
}

export async function restoreNoteVersion(id, versionId) {
  const response = await apiClient.post(`/notes/${id}/versions/${versionId}/restore`);
  return response.data.data.note;
}

export async function lockNote(id, password) {
  const response = await apiClient.post(`/notes/${id}/lock`, { password });
  return response.data.data.note;
}

export async function unlockNote(id, password) {
  const response = await apiClient.post(`/notes/${id}/unlock`, { password });
  return response.data.data.note;
}

export async function exportNoteDocx(id) {
  const response = await apiClient.get(`/notes/${id}/export/docx`, { responseType: 'blob' });
  const disposition = response.headers['content-disposition'] || '';
  const match = disposition.match(/filename="([^"]+)"/);
  return {
    blob: response.data,
    filename: match?.[1] || 'note.docx',
  };
}

export async function permanentlyDeleteNote(id) {
  await apiClient.delete(`/notes/${id}/permanent`);
}

export async function getNoteCounts() {
  const response = await apiClient.get('/notes/counts');
  return response.data.data.counts;
}

export async function acceptAiSuggestions(id, payload = {}) {
  const response = await apiClient.post(`/notes/${id}/ai/accept`, payload);
  return response.data.data.note;
}

export async function dismissAiSuggestions(id) {
  const response = await apiClient.post(`/notes/${id}/ai/dismiss`);
  return response.data.data.note;
}

export async function refreshAiSuggestions(id) {
  const response = await apiClient.post(`/notes/${id}/ai/refresh`);
  return response.data.data;
}

export async function exportNotes() {
  const response = await apiClient.get('/notes/export', { responseType: 'blob' });
  const disposition = response.headers['content-disposition'] || '';
  const match = disposition.match(/filename="([^"]+)"/);
  return {
    blob: response.data,
    filename: match?.[1] || 'notes-export.json',
  };
}

export async function importNotes(file) {
  const form = new FormData();
  form.append('file', file);
  const response = await apiClient.post('/notes/import', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.data;
}


export async function uploadAttachment(noteId, file) {
  const form = new FormData();
  form.append('image', file);
  const response = await apiClient.post(`/notes/${noteId}/attachments`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.data.attachment;
}

export async function listNoteAttachments(noteId) {
  const response = await apiClient.get(`/notes/${noteId}/attachments`);
  return response.data.data.attachments;
}

export async function uploadNoteFile(noteId, file) {
  const form = new FormData();
  form.append('file', file);
  const response = await apiClient.post(`/notes/${noteId}/files`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.data.attachment;
}

export async function deleteNoteAttachment(noteId, attachmentId) {
  await apiClient.delete(`/notes/${noteId}/files/${attachmentId}`);
}

export async function getRecentNotes(limit = 4) {
  const data = await listNotes({ sort: 'updated', limit });
  const payload = data?.notes ?? data ?? [];
  return Array.isArray(payload) ? payload : [];
}
