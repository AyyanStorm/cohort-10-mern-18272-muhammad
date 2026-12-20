import apiClient from './client.js';

export async function createPeriodicNote(payload) {
  const response = await apiClient.post('/knowledge/periodic', payload);
  return response.data.data;
}

export async function listWikiNotes() {
  const response = await apiClient.get('/knowledge/wiki');
  return response.data.data.notes ?? [];
}

export async function createWikiNote(payload) {
  const response = await apiClient.post('/knowledge/wiki', payload);
  return response.data.data.note;
}

export async function getNoteLinks(noteId) {
  const response = await apiClient.get(`/knowledge/notes/${noteId}/links`);
  return response.data.data;
}

export async function getNoteProperties(noteId) {
  const response = await apiClient.get(`/knowledge/notes/${noteId}/properties`);
  return response.data.data.properties ?? [];
}

export async function setNoteProperties(noteId, properties) {
  const response = await apiClient.put(`/knowledge/notes/${noteId}/properties`, { properties });
  return response.data.data.properties ?? [];
}

export async function listCollections() {
  const response = await apiClient.get('/knowledge/collections');
  return response.data.data.collections ?? [];
}

export async function createCollection(payload) {
  const response = await apiClient.post('/knowledge/collections', payload);
  return response.data.data.collection;
}

export async function deleteCollection(id) {
  const response = await apiClient.delete(`/knowledge/collections/${id}`);
  return response.data.data;
}

export async function getCollectionNotes(id) {
  const response = await apiClient.get(`/knowledge/collections/${id}/notes`);
  return response.data.data;
}

export async function getGraph(filters = {}) {
  const response = await apiClient.get('/knowledge/graph', { params: filters });
  return response.data.data;
}

export async function linkNoteEntity(noteId, payload) {
  const response = await apiClient.post(`/knowledge/notes/${noteId}/links/entity`, payload);
  return response.data.data.link;
}

export async function unlinkNoteEntity(noteId, linkId) {
  const response = await apiClient.delete(`/knowledge/notes/${noteId}/links/entity/${linkId}`);
  return response.data.data;
}
