import apiClient from './client.js';

export async function fetchMe() {
  const response = await apiClient.get('/users/me');
  return response.data.data.user;
}

export async function updateMe(payload) {
  const response = await apiClient.patch('/users/me', payload);
  return response.data.data.user;
}
