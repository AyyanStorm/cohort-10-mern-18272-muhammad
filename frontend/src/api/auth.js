import apiClient from './client.js';

export async function signupRequest(payload) {
  const response = await apiClient.post('/auth/signup', payload);
  return response.data.data;
}

export async function loginRequest(payload) {
  const response = await apiClient.post('/auth/login', payload);
  return response.data.data;
}

export async function verifyTwoFactorLoginRequest(payload) {
  const response = await apiClient.post('/auth/login/2fa', payload);
  return response.data.data;
}

export async function getTwoFactorStatusRequest() {
  const response = await apiClient.get('/auth/2fa/status');
  return response.data.data;
}

export async function setupTwoFactorRequest(payload) {
  const response = await apiClient.post('/auth/2fa/setup', payload);
  return response.data.data;
}

export async function enableTwoFactorRequest(payload) {
  const response = await apiClient.post('/auth/2fa/enable', payload);
  return response.data.data;
}

export async function disableTwoFactorRequest(payload) {
  const response = await apiClient.post('/auth/2fa/disable', payload);
  return response.data.data;
}

export async function regenerateBackupCodesRequest(payload) {
  const response = await apiClient.post('/auth/2fa/backup-codes', payload);
  return response.data.data;
}

export async function logoutRequest(config = {}) {
  // withCredentials makes sure the httpOnly session cookie is sent so the
  // server can revoke this session's token (and clear the cookie).
  await apiClient.post('/auth/logout', {}, { ...config, withCredentials: true });
}

export async function refreshSessionRequest(config = {}) {
  const response = await apiClient.post('/auth/refresh', {}, { ...config, _skipAuthRefresh: true });
  return response.data.data;
}

export async function forgotPasswordRequest(email) {
  const response = await apiClient.post('/auth/forgot-password', { email });
  return response.data.data;
}

export async function resetPasswordRequest({ token, password }) {
  const response = await apiClient.post('/auth/reset-password', { token, password });
  return response.data.data;
}

export async function supabaseLoginRequest(accessToken) {
  const response = await apiClient.post('/auth/supabase', { accessToken });
  return response.data.data;
}

export async function verifyEmailRequest(token) {
  const response = await apiClient.post('/auth/verify-email', { token });
  return response.data.data;
}

export async function resendVerificationRequest(email) {
  const response = await apiClient.post('/auth/resend-verification', { email });
  return response.data.data;
}
