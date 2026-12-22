import apiClient from './client.js';

const unwrap = (promise) => promise.then((response) => response.data.data);

export const listRules = () => unwrap(apiClient.get('/automation/rules'));
export const createRule = (payload) => unwrap(apiClient.post('/automation/rules', payload));
export const updateRule = (id, payload) => unwrap(apiClient.patch(`/automation/rules/${id}`, payload));
export const deleteRule = (id) => unwrap(apiClient.delete(`/automation/rules/${id}`));
export const listRuns = () => unwrap(apiClient.get('/automation/runs'));
export const runRule = (id) => unwrap(apiClient.post(`/automation/rules/${id}/run`));
export const listInboundTokens = () => unwrap(apiClient.get('/automation/inbound-tokens'));
export const createInboundToken = (payload) => unwrap(apiClient.post('/automation/inbound-tokens', payload));
export const revokeInboundToken = (id) => unwrap(apiClient.delete(`/automation/inbound-tokens/${id}`));
