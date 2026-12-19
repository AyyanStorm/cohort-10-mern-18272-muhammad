import apiClient from './client.js';

export async function listReminders(params = {}) {
  const response = await apiClient.get('/reminders', { params });
  return response.data.data;
}

export async function createReminder(payload) {
  const response = await apiClient.post('/reminders', payload);
  return response.data.data.reminder;
}

export async function updateReminder(id, payload) {
  const response = await apiClient.patch(`/reminders/${id}`, payload);
  return response.data.data.reminder;
}

export async function deleteReminder(id) {
  await apiClient.delete(`/reminders/${id}`);
}
