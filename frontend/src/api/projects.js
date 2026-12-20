import apiClient from './client.js';

export async function listProjects(params = {}) {
  const response = await apiClient.get('/projects', { params });
  return response.data.data.projects ?? [];
}

export async function getProject(id) {
  const response = await apiClient.get(`/projects/${id}`);
  return response.data.data;
}

export async function createProject(payload) {
  const response = await apiClient.post('/projects', payload);
  return response.data.data;
}

export async function updateProject(id, payload) {
  const response = await apiClient.patch(`/projects/${id}`, payload);
  return response.data.data;
}

export async function deleteProject(id) {
  const response = await apiClient.delete(`/projects/${id}`);
  return response.data.data;
}

export async function archiveProject(id) {
  const response = await apiClient.post(`/projects/${id}/archive`);
  return response.data.data;
}

export async function unarchiveProject(id) {
  const response = await apiClient.post(`/projects/${id}/unarchive`);
  return response.data.data;
}

export async function duplicateProject(id) {
  const response = await apiClient.post(`/projects/${id}/duplicate`);
  return response.data.data;
}

export async function listProjectTasks(id) {
  const response = await apiClient.get(`/projects/${id}/tasks`, { params: { limit: 500 } });
  return response.data.data.tasks ?? [];
}

export async function createProjectColumn(id, payload) {
  const response = await apiClient.post(`/projects/${id}/columns`, payload);
  return response.data.data.column;
}

export async function updateProjectColumn(id, columnId, payload) {
  const response = await apiClient.patch(`/projects/${id}/columns/${columnId}`, payload);
  return response.data.data.column;
}

export async function deleteProjectColumn(id, columnId) {
  const response = await apiClient.delete(`/projects/${id}/columns/${columnId}`);
  return response.data.data;
}

export async function moveProjectTask(id, taskId, columnId) {
  const response = await apiClient.post(`/projects/${id}/tasks/${taskId}/move`, { columnId });
  return response.data.data;
}

export async function listProjectViews(id) {
  const response = await apiClient.get(`/projects/${id}/views`);
  return response.data.data.views ?? [];
}

export async function createProjectView(id, payload) {
  const response = await apiClient.post(`/projects/${id}/views`, payload);
  return response.data.data.view;
}

export async function updateProjectView(id, viewId, payload) {
  const response = await apiClient.patch(`/projects/${id}/views/${viewId}`, payload);
  return response.data.data.view;
}

export async function deleteProjectView(id, viewId) {
  const response = await apiClient.delete(`/projects/${id}/views/${viewId}`);
  return response.data.data;
}
