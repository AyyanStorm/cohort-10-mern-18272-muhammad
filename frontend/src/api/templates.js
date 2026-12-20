import apiClient from './client.js';

export async function listTemplates(kind = null) {
  const response = await apiClient.get('/templates', { params: kind ? { kind } : {} });
  return response.data.data.templates;
}

export async function createTemplate(payload) {
  const response = await apiClient.post('/templates', payload);
  return response.data.data.template;
}

export async function updateTemplate(id, payload) {
  const response = await apiClient.put(`/templates/${id}`, payload);
  return response.data.data.template;
}

export async function deleteTemplate(id) {
  await apiClient.delete(`/templates/${id}`);
}

export async function applyTemplate(id) {
  const response = await apiClient.post(`/templates/${id}/apply`);
  return response.data.data.project;
}
