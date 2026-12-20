import apiClient from './client.js';

export async function listCaptureTokens() {
  const response = await apiClient.get('/capture/tokens');
  return response.data.data.tokens ?? [];
}

export async function createCaptureToken(name) {
  const response = await apiClient.post('/capture/tokens', { name });
  return response.data.data;
}

export async function revokeCaptureToken(id) {
  const response = await apiClient.delete(`/capture/tokens/${id}`);
  return response.data.data;
}

export async function captureWebClip(payload) {
  const response = await apiClient.post('/capture', payload);
  return response.data.data;
}

export async function listClips(params = {}) {
  const response = await apiClient.get('/capture/items', { params });
  return response.data.data.items ?? [];
}

export async function updateClip(id, payload) {
  const response = await apiClient.patch(`/capture/items/${id}`, payload);
  return response.data.data.clip;
}

export async function deleteClip(id) {
  const response = await apiClient.delete(`/capture/items/${id}`);
  return response.data.data;
}
