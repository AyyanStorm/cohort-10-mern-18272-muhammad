import apiClient from './client.js';

const unwrap = (promise) => promise.then((response) => response.data.data);

export const getWorkspaceOverview = (workspaceId) => unwrap(apiClient.get(`/workspaces/${workspaceId}/overview`));
export const addWorkspaceMember = (workspaceId, payload) => unwrap(apiClient.post(`/workspaces/${workspaceId}/members`, payload));
export const updateWorkspaceMember = (workspaceId, memberId, payload) =>
  unwrap(apiClient.patch(`/workspaces/${workspaceId}/members/${memberId}`, payload));
export const removeWorkspaceMember = (workspaceId, memberId) =>
  unwrap(apiClient.delete(`/workspaces/${workspaceId}/members/${memberId}`));
export const revokeWorkspaceInvite = (workspaceId, inviteId) =>
  unwrap(apiClient.delete(`/workspaces/${workspaceId}/invites/${inviteId}`));
