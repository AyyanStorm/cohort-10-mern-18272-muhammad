import apiClient from './client.js';

export async function listSavedSearches() {
  const response = await apiClient.get('/searches');
  return response.data.data.savedSearches ?? [];
}

export async function createSavedSearch(payload) {
  const response = await apiClient.post('/searches', payload);
  return response.data.data.savedSearch;
}

export async function updateSavedSearch(id, payload) {
  const response = await apiClient.patch(`/searches/${id}`, payload);
  return response.data.data.savedSearch;
}

export async function deleteSavedSearch(id) {
  await apiClient.delete(`/searches/${id}`);
}

export async function listSearchHistory() {
  const response = await apiClient.get('/searches/history');
  return response.data.data.history ?? [];
}

export async function recordSearchHistory(payload) {
  const response = await apiClient.post('/searches/history', payload);
  return response.data.data.historyItem;
}

export async function clearSearchHistory() {
  await apiClient.delete('/searches/history');
}

export async function getSearchSuggestions(q = '', limit = 8) {
  const params = { limit };
  if (q) params.q = q;
  const response = await apiClient.get('/searches/suggestions', { params });
  return response.data.data.suggestions ?? [];
}
