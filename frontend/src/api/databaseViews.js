import apiClient from './client.js';

export async function listDatabaseViews() {
  const response = await apiClient.get('/database-views');
  return response.data.data.views ?? [];
}

export async function createDatabaseView(payload) {
  const response = await apiClient.post('/database-views', payload);
  return response.data.data.view;
}

export async function deleteDatabaseView(id) {
  const response = await apiClient.delete(`/database-views/${id}`);
  return response.data.data;
}

export async function getDatabaseViewRows(id) {
  const response = await apiClient.get(`/database-views/${id}/rows`);
  return response.data.data;
}

export async function universalSearch(q) {
  const response = await apiClient.get('/searches/universal', { params: { q } });
  return response.data.data.results;
}
