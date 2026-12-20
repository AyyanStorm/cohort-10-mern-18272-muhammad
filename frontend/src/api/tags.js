import apiClient from './client.js';

export async function listTags() {
  const response = await apiClient.get('/tags');
  return response.data.data;
}

export async function createTag(name, color = undefined, parentId = undefined) {
  const payload = { name };
  if (color !== undefined) payload.color = color;
  if (parentId !== undefined) payload.parentId = parentId;
  const response = await apiClient.post('/tags', payload);
  return response.data.data.tag;
}

export async function renameTag(id, name, color = undefined, parentId = undefined) {
  const payload = { name };
  if (color !== undefined) payload.color = color;
  if (parentId !== undefined) payload.parentId = parentId;
  const response = await apiClient.patch(`/tags/${id}`, payload);
  return response.data.data.tag;
}

export async function deleteTag(id) {
  await apiClient.delete(`/tags/${id}`);
}

// Accepts { tagId } for an existing tag or { name } to create-or-reuse by name.
export async function attachTagToNote(noteId, payload) {
  const response = await apiClient.post(`/notes/${noteId}/tags`, payload);
  return response.data.data;
}

export async function detachTagFromNote(noteId, tagId) {
  const response = await apiClient.delete(`/notes/${noteId}/tags/${tagId}`);
  return response.data.data;
}
