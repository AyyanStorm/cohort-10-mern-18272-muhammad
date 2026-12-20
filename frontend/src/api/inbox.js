import apiClient from './client.js';
import { API_URL } from '../config/env.js';

export function inboxFileUrl(id) {
  return `${API_URL}/inbox/${id}/file`;
}

export async function listInbox(params = {}) {
  const response = await apiClient.get('/inbox', { params });
  return response.data.data;
}

export async function getInboxCounts() {
  const response = await apiClient.get('/inbox/counts');
  return response.data.data;
}

export async function createInboxItem(payload) {
  const response = await apiClient.post('/inbox', payload);
  return response.data.data.item;
}

export async function uploadInboxFile(file, title = '') {
  const form = new FormData();
  form.append('file', file);
  if (title.trim()) form.append('title', title.trim());
  const response = await apiClient.post('/inbox/files', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return response.data.data.item;
}

export async function updateInboxItem(id, payload) {
  const response = await apiClient.patch(`/inbox/${id}`, payload);
  return response.data.data.item;
}

export async function organizeInboxItem(id, payload) {
  const response = await apiClient.post(`/inbox/${id}/organize`, payload);
  return response.data.data;
}

export async function deleteInboxItem(id) {
  await apiClient.delete(`/inbox/${id}`);
}
