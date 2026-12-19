import apiClient from './client.js';

export async function listNotifications(params = {}) {
  const response = await apiClient.get('/notifications', { params });
  return response.data.data;
}

export async function getUnreadNotificationCount() {
  const response = await apiClient.get('/notifications/unread-count');
  return response.data.data;
}

export async function getNotificationPreferences() {
  const response = await apiClient.get('/notifications/preferences');
  return response.data.data.preferences;
}

export async function updateNotificationPreferences(payload) {
  const response = await apiClient.patch('/notifications/preferences', payload);
  return response.data.data.preferences;
}

export async function markNotificationRead(id) {
  const response = await apiClient.post(`/notifications/${id}/read`);
  return response.data.data;
}

export async function markAllNotificationsRead() {
  const response = await apiClient.post('/notifications/read-all');
  return response.data.data;
}

export async function snoozeNotification(id, payload) {
  const response = await apiClient.post(`/notifications/${id}/snooze`, payload);
  return response.data.data;
}
