import apiClient from './client.js';

export async function listQuickLinks() {
  const response = await apiClient.get('/quick-links');
  return response.data.data.quickLinks ?? [];
}

export async function createQuickLink(payload) {
  const response = await apiClient.post('/quick-links', payload);
  return response.data.data.quickLink;
}

export async function updateQuickLink(id, payload) {
  const response = await apiClient.patch(`/quick-links/${id}`, payload);
  return response.data.data.quickLink;
}

export async function deleteQuickLink(id) {
  const response = await apiClient.delete(`/quick-links/${id}`);
  return response.data.data;
}
