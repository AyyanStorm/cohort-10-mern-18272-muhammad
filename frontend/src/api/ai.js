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

export function extractAiTasks(payload) {
  return apiClient.post('/ai/extract/tasks', payload).then((response) => response.data.data);
}

export function applyAiTasks(payload) {
  return apiClient.post('/ai/extract/tasks/apply', payload).then((response) => response.data.data);
}

export function summarizeAiMeeting(payload) {
  return apiClient.post('/ai/meetings/summary', payload).then((response) => response.data.data);
}

export function organizeAiNotes(payload) {
  return apiClient.post('/ai/organize', payload).then((response) => response.data.data);
}

export function summarizeAiAudio(transcriptId) {
  return apiClient
    .post('/ai/audio/summary', { transcriptId })
    .then((response) => response.data.data);
}

export function generateStudySet(payload) {
  return apiClient.post('/ai/study/generate', payload).then((response) => response.data.data);
}

export function listStudyItems(params = {}) {
  return apiClient.get('/ai/study/items', { params }).then((response) => response.data.data.items ?? []);
}

export function saveStudyItem(payload) {
  return apiClient.post('/ai/study/items', payload).then((response) => response.data.data);
}

export function deleteStudyItem(id) {
  return apiClient.delete(`/ai/study/items/${id}`);
}

export function planAiDay(date) {
  return apiClient.post('/ai/plan/day', { date }).then((response) => response.data.data);
}

export function prioritizeAiTasks() {
  return apiClient.post('/ai/plan/tasks', {}).then((response) => response.data.data);
}

export function summarizeAiProject(projectId) {
  return apiClient.post(`/ai/projects/${projectId}/summary`, {}).then((response) => response.data.data);
}

export function listAiConversations() {
  return apiClient.get('/ai/conversations').then((response) => response.data.data.items ?? []);
}

export function createAiConversation(payload = {}) {
  return apiClient.post('/ai/conversations', payload).then((response) => response.data.data);
}

export function getAiConversation(id) {
  return apiClient.get(`/ai/conversations/${id}`).then((response) => response.data.data);
}

export function deleteAiConversation(id) {
  return apiClient.delete(`/ai/conversations/${id}`);
}

export function postAiChatMessage(id, content) {
  return apiClient.post(`/ai/conversations/${id}/messages`, { content }).then((response) => response.data.data);
}

export function getAiPrivacyReport() {
  return apiClient.get('/ai/privacy').then((response) => response.data.data);
}

export function getAiAudit(params = {}) {
  return apiClient.get('/ai/audit', { params }).then((response) => response.data.data);
}

export function clearAiHistory() {
  return apiClient.delete('/ai/history').then((response) => response.data.data);
}
