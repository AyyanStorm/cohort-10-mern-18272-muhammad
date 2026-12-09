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
