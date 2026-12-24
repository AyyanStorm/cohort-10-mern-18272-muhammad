import apiClient from './client.js';

function filenameFromDisposition(header, fallback) {
  const match = /filename="?([^"]+)"?/i.exec(header || '');
  return match?.[1] || fallback;
}

export async function listDatabases() {
  const response = await apiClient.get('/databases');
  return { databases: response.data.data.databases ?? [], templates: response.data.data.templates ?? [] };
}

export async function createDatabase(payload) {
  const response = await apiClient.post('/databases', payload);
  return response.data.data;
}

export async function getDatabase(id) {
  const response = await apiClient.get(`/databases/${id}`);
  return response.data.data;
}

export async function updateDatabase(id, payload) {
  const response = await apiClient.patch(`/databases/${id}`, payload);
  return response.data.data;
}

export async function deleteDatabase(id) {
  await apiClient.delete(`/databases/${id}`);
}

export async function createDatabaseProperty(id, payload) {
  const response = await apiClient.post(`/databases/${id}/properties`, payload);
  return response.data.data.property;
}

export async function deleteDatabaseProperty(id, propertyId) {
  await apiClient.delete(`/databases/${id}/properties/${propertyId}`);
}

export async function getDatabaseRows(id, params = {}) {
  const response = await apiClient.get(`/databases/${id}/rows`, { params });
  return response.data.data;
}

export async function createDatabaseRow(id, values) {
  const response = await apiClient.post(`/databases/${id}/rows`, { values });
  return response.data.data.row;
}

export async function updateDatabaseRow(id, rowId, values) {
  const response = await apiClient.patch(`/databases/${id}/rows/${rowId}`, { values });
  return response.data.data.row;
}

export async function deleteDatabaseRow(id, rowId) {
  await apiClient.delete(`/databases/${id}/rows/${rowId}`);
}

export async function exportDatabaseFile(id, format) {
  const response = await apiClient.get(`/databases/${id}/export`, {
    params: { format },
    responseType: 'blob',
  });
  return {
    blob: response.data,
    filename: filenameFromDisposition(response.headers['content-disposition'], `database.${format}`),
  };
}

export async function importDatabaseFile(id, file) {
  const formData = new FormData();
  formData.append('file', file);
  const response = await apiClient.post(`/databases/${id}/import`, formData);
  return response.data.data;
}

export async function listDatabaseViews(id) {
  const response = await apiClient.get(`/databases/${id}/views`);
  return response.data.data.views ?? [];
}

export async function createDatabaseView(id, payload) {
  const response = await apiClient.post(`/databases/${id}/views`, payload);
  return response.data.data.view;
}

export async function deleteDatabaseView(id, viewId) {
  await apiClient.delete(`/databases/${id}/views/${viewId}`);
}
