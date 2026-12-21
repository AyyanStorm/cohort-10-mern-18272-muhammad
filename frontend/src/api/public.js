import apiClient from './client.js';

export const getPublicShare = (token) => apiClient.get(`/public/shares/${encodeURIComponent(token)}`);
export const reportPublicShare = (token, payload) => apiClient.post(`/public/shares/${encodeURIComponent(token)}/report`, payload);
