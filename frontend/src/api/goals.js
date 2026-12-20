import apiClient from './client.js';

export async function listGoals(date) {
  const response = await apiClient.get('/goals', { params: date ? { date } : {} });
  return response.data.data;
}

export async function createGoal(payload) {
  const response = await apiClient.post('/goals', payload);
  return response.data.data.goal;
}

export async function updateGoal(id, payload) {
  const response = await apiClient.patch(`/goals/${id}`, payload);
  return response.data.data.goal;
}

export async function deleteGoal(id) {
  await apiClient.delete(`/goals/${id}`);
}
