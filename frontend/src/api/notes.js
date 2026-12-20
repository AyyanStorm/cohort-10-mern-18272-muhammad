import apiClient from './client.js';

export async function listNotes(params = {}) {
  const response = await apiClient.get('/notes', { params });
  return response.data.data;
}

export async function getNote(id) {
  const response = await apiClient.get(`/notes/${id}`);
  return response.data.data.note;
}

export async function createNote(payload) {
  const response = await apiClient.post('/notes', payload);
  return response.data.data.note;
}

export async function updateNote(id, payload) {
  const response = await apiClient.put(`/notes/${id}`, payload);
  return response.data.data.note;
}

export async function deleteNote(id) {
  await apiClient.delete(`/notes/${id}`);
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
  const response = await apiClient.get('/notes', { params: { sort: 'updated', limit } });
  const payload = response.data?.data ?? response.data ?? {};
  return payload.notes ?? [];
}
