import apiClient from './client.js';

export async function listTemplates() {
  const response = await apiClient.get('/templates');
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
