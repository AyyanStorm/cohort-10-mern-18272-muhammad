import apiClient from './client.js';

export async function listIntegrations() {
  const response = await apiClient.get('/integrations');
  return response.data.data;
}

export async function connectIntegration(provider) {
  const response = await apiClient.post(`/integrations/${provider}/connect`);
  return response.data.data;
}

export async function disconnectIntegration(provider) {
  const response = await apiClient.delete(`/integrations/connections/${provider}`);
  return response.data.data;
}
