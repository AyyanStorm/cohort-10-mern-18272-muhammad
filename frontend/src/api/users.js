import apiClient from './client.js';

export async function fetchMe() {
  const response = await apiClient.get('/users/me');
  return response.data.data.user;
}
