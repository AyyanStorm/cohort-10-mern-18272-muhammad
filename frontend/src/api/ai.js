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
