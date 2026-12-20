import apiClient from './client.js';

export async function listCanvases() {
  const response = await apiClient.get('/canvases');
  return response.data.data.canvases ?? [];
}

export async function createCanvas(payload) {
  const response = await apiClient.post('/canvases', payload);
  return response.data.data.canvas;
}

export async function updateCanvas(id, payload) {
  const response = await apiClient.patch(`/canvases/${id}`, payload);
  return response.data.data.canvas;
}

export async function deleteCanvas(id) {
  const response = await apiClient.delete(`/canvases/${id}`);
  return response.data.data;
}
