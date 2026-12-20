import apiClient from './client.js';

export async function listCategories() {
  const response = await apiClient.get('/categories');
  return response.data.data.categories ?? [];
}

export async function createCategory(name, parentId = undefined, appearance = undefined) {
  const payload = { name };
  if (parentId !== undefined) payload.parentId = parentId;
  if (appearance && typeof appearance === 'object') Object.assign(payload, appearance);
  const response = await apiClient.post('/categories', payload);
  return response.data.data.category;
}

export async function renameCategory(id, name, parentId = undefined, appearance = undefined) {
  const payload = { name };
  if (parentId !== undefined) payload.parentId = parentId;
  if (appearance && typeof appearance === 'object') Object.assign(payload, appearance);
  const response = await apiClient.patch(`/categories/${id}`, payload);
  return response.data.data.category;
}

export async function deleteCategory(id) {
  const response = await apiClient.delete(`/categories/${id}`);
  return response.data.data;
}
