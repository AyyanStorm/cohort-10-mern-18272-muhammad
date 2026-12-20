import apiClient from './client.js';

export async function listTranscripts(params = {}) {
  const response = await apiClient.get('/transcripts', { params });
  return response.data.data.transcripts ?? [];
}

export async function getTranscriptForAttachment(attachmentId) {
  const response = await apiClient.get(`/transcripts/attachment/${attachmentId}`);
  return response.data.data.transcript;
}

export async function createTranscript(payload) {
  const response = await apiClient.post('/transcripts', payload);
  return response.data.data.transcript;
}

export async function updateTranscript(id, payload) {
  const response = await apiClient.patch(`/transcripts/${id}`, payload);
  return response.data.data.transcript;
}

export async function deleteTranscript(id) {
  const response = await apiClient.delete(`/transcripts/${id}`);
  return response.data.data;
}

export async function transcribeTranscript(id, language = '') {
  const response = await apiClient.post(`/transcripts/${id}/transcribe`, { language });
  return response.data.data.transcript;
}

export async function getTranscriptionProvider() {
  const response = await apiClient.get('/transcripts/providers');
  return response.data.data.provider;
}
