import apiClient from './client.js';

export async function listWorkspaces() {
  const response = await apiClient.get('/workspaces');
  return response.data.data;
}

export async function createWorkspace(payload) {
  const response = await apiClient.post('/workspaces', payload);
  return response.data.data.workspace;
}

export async function updateWorkspace(id, payload) {
  const response = await apiClient.patch(`/workspaces/${id}`, payload);
  return response.data.data.workspace;
}

export async function deleteWorkspace(id) {
  await apiClient.delete(`/workspaces/${id}`);
}
