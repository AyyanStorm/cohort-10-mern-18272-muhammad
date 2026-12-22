import apiClient from './client.js';

const unwrap = (promise) => promise.then((response) => response.data.data);

export const listApiKeys = () => unwrap(apiClient.get('/developer/api-keys'));
export const createApiKey = (payload) => unwrap(apiClient.post('/developer/api-keys', payload));
export const revokeApiKey = (id) => unwrap(apiClient.delete(`/developer/api-keys/${id}`));
export const rotateApiKey = (id) => unwrap(apiClient.post(`/developer/api-keys/${id}/rotate`));
export const listWebhooks = () => unwrap(apiClient.get('/developer/webhooks'));
export const createWebhook = (payload) => unwrap(apiClient.post('/developer/webhooks', payload));
export const removeWebhook = (id) => unwrap(apiClient.delete(`/developer/webhooks/${id}`));
export const rotateWebhookSecret = (id) => unwrap(apiClient.post(`/developer/webhooks/${id}/rotate-secret`));
export const listDeliveries = (id) => unwrap(apiClient.get(`/developer/webhooks/${id}/deliveries`));
