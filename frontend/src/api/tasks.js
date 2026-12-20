import apiClient from './client.js';

export async function listTasks(params = {}) {
  const response = await apiClient.get('/tasks', { params });
  return response.data.data;
}

export async function getTaskSummary() {
  const response = await apiClient.get('/tasks/summary');
  return response.data.data;
}

export async function getTaskMeta() {
  const response = await apiClient.get('/tasks/meta');
  return response.data.data;
}

export async function getTask(id) {
  const response = await apiClient.get(`/tasks/${id}`);
  return response.data.data.task;
}

export async function createTask(payload) {
  const response = await apiClient.post('/tasks', payload);
  return response.data.data.task;
}

export async function updateTask(id, payload) {
  const response = await apiClient.patch(`/tasks/${id}`, payload);
  return response.data.data.task;
}

export async function deleteTask(id) {
  await apiClient.delete(`/tasks/${id}`);
}

export async function restoreTask(id) {
  const response = await apiClient.post(`/tasks/${id}/restore`);
  return response.data.data.task;
}

export async function permanentlyDeleteTask(id) {
  await apiClient.delete(`/tasks/${id}/permanent`);
}

export async function archiveTask(id) {
  const response = await apiClient.post(`/tasks/${id}/archive`);
  return response.data.data.task;
}

export async function unarchiveTask(id) {
  const response = await apiClient.post(`/tasks/${id}/unarchive`);
  return response.data.data.task;
}

export async function duplicateTask(id) {
  const response = await apiClient.post(`/tasks/${id}/duplicate`);
  return response.data.data.task;
}

export async function convertTaskToNote(id) {
  const response = await apiClient.post(`/tasks/${id}/convert-to-note`);
  return response.data.data;
}

export async function bulkTasks(payload) {
  const response = await apiClient.post('/tasks/bulk', payload);
  return response.data.data;
}

export async function listTaskComments(id) {
  const response = await apiClient.get(`/tasks/${id}/comments`);
  return response.data.data.comments ?? [];
}

export async function addTaskComment(id, body) {
  const response = await apiClient.post(`/tasks/${id}/comments`, { body });
  return response.data.data.comment;
}

export async function deleteTaskComment(id, commentId) {
  const response = await apiClient.delete(`/tasks/${id}/comments/${commentId}`);
  return response.data.data;
}

export async function getTaskActivity(id) {
  const response = await apiClient.get(`/tasks/${id}/activity`);
  return response.data.data.activity ?? [];
}
