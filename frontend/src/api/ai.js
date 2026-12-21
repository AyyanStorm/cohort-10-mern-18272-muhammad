import apiClient from './client.js';

export function getAiStatus() {
  return apiClient.get('/ai/status').then((response) => response.data.data);
}

export function getAiUsage(limit = 20) {
  return apiClient
    .get('/ai/usage', { params: { limit } })
    .then((response) => response.data.data);
}

export function rebuildAiIndex() {
  return apiClient.post('/ai/index/rebuild').then((response) => response.data.data);
}

export function runWritingAssistant(payload) {
  return apiClient.post('/ai/writing', payload).then((response) => response.data.data);
}

export function generateNoteDraft(payload) {
  return apiClient.post('/ai/notes/generate', payload).then((response) => response.data.data);
}

export function askNotes(question) {
  return apiClient.post('/ai/ask', { question }).then((response) => response.data.data);
}

export function searchAiNotes(q, limit = 8) {
  return apiClient
    .get('/ai/search', { params: { q, limit } })
    .then((response) => response.data.data);
}

export function getRelatedNotes(noteId) {
  return apiClient.get(`/ai/notes/${noteId}/related`).then((response) => response.data.data);
}

export function getDuplicateNotes(threshold) {
  return apiClient
    .get('/ai/duplicates', { params: threshold ? { threshold } : {} })
    .then((response) => response.data.data);
}

export function getOrganizeSuggestions(noteId) {
  return apiClient
    .get(`/ai/notes/${noteId}/organize-suggestions`)
    .then((response) => response.data.data);
}
