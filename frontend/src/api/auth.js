import apiClient from './client.js';

export async function signupRequest(payload) {
  const response = await apiClient.post('/auth/signup', payload);
  return response.data.data;
}

export async function loginRequest(payload) {
  const response = await apiClient.post('/auth/login', payload);
  return response.data.data;
}

export async function logoutRequest() {
  await apiClient.post('/auth/logout');
}

export async function forgotPasswordRequest(email) {
  const response = await apiClient.post('/auth/forgot-password', { email });
  return response.data.data;
}

export async function resetPasswordRequest({ token, password }) {
  const response = await apiClient.post('/auth/reset-password', { token, password });
  return response.data.data;
}
