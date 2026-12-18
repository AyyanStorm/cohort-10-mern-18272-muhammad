import apiClient from './client.js';

export async function listCategories() {
  const response = await apiClient.get('/categories');
  return response.data.data.categories ?? [];
}

export async function createCategory(name) {
  const response = await apiClient.post('/categories', { name });
  return response.data.data.category;
}

export async function renameCategory(id, name) {
  const response = await apiClient.patch(`/categories/${id}`, { name });
  return response.data.data.category;
}

export async function deleteCategory(id) {
  const response = await apiClient.delete(`/categories/${id}`);
  return response.data.data;
}
