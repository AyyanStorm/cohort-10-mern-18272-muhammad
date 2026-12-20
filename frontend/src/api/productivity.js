import apiClient from './client.js';

export async function getProductivityOverview(date) {
  const response = await apiClient.get('/productivity/overview', { params: { date } });
  return response.data.data.overview;
}

export async function getProductivityStats(date, days = 84) {
  const response = await apiClient.get('/productivity/stats', { params: { date, days } });
  return response.data.data.stats;
}

export async function createFocusSession(payload) {
  const response = await apiClient.post('/productivity/focus', payload);
  return response.data.data.focus;
}

export async function deleteFocusSession(id) {
  const response = await apiClient.delete(`/productivity/focus/${id}`);
  return response.data.data;
}

export async function listHabits(date) {
  const response = await apiClient.get('/productivity/habits', { params: { date } });
  return response.data.data.habits ?? [];
}

export async function createHabit(payload) {
  const response = await apiClient.post('/productivity/habits', payload);
  return response.data.data.habit;
}

export async function updateHabit(id, payload) {
  const response = await apiClient.patch(`/productivity/habits/${id}`, payload);
  return response.data.data.habit;
}

export async function deleteHabit(id) {
  const response = await apiClient.delete(`/productivity/habits/${id}`);
  return response.data.data;
}

export async function toggleHabit(id, date) {
  const response = await apiClient.post(`/productivity/habits/${id}/toggle`, { date });
  return response.data.data;
}

export async function getJournal(date) {
  const response = await apiClient.get('/productivity/journal', { params: { date } });
  return response.data.data.journal;
}

export async function saveJournal(payload) {
  const response = await apiClient.put('/productivity/journal', payload);
  return response.data.data.journal;
}
