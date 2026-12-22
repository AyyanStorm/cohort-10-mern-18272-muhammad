import apiClient from './client.js';

const unwrap = (promise) => promise.then((response) => response.data.data);

export const createShareLink = (payload) => unwrap(apiClient.post('/sharing/links', payload));
export const listShareLinks = (params) => unwrap(apiClient.get('/sharing/links', { params }));
export const revokeShareLink = (id) => unwrap(apiClient.delete(`/sharing/links/${id}`));
export const inviteCollaborator = (payload) => unwrap(apiClient.post('/sharing/collaborators', payload));
export const listCollaborators = (params) => unwrap(apiClient.get('/sharing/collaborators', { params }));
export const revokeCollaborator = (id) => unwrap(apiClient.delete(`/sharing/collaborators/${id}`));
export const revokeShareInvite = (id) => unwrap(apiClient.delete(`/sharing/invites/${id}`));
export const acceptShareInvite = (token) => unwrap(apiClient.post('/sharing/invites/accept', { token }));
export const listSharedWithMe = () => unwrap(apiClient.get('/sharing/shared'));
export const listShareActivity = (params) => unwrap(apiClient.get('/sharing/activity', { params }));
export const exportSharedResource = (params) => unwrap(apiClient.get('/sharing/export', { params }));

export default {
  createShareLink,
  listShareLinks,
  revokeShareLink,
  inviteCollaborator,
  listCollaborators,
  revokeCollaborator,
  revokeShareInvite,
  acceptShareInvite,
  listSharedWithMe,
  listShareActivity,
  exportSharedResource,
};
