import apiClient from './client.js';

const unwrap = (promise) => promise.then((res) => res.data.data);

export const adminApi = {
  stats: () => unwrap(apiClient.get('/admin/stats')),
  jobs: (params) => unwrap(apiClient.get('/admin/jobs', { params })),
  retryJob: (id) => unwrap(apiClient.post(`/admin/jobs/${id}/retry`)),
  discardJob: (id) => unwrap(apiClient.delete(`/admin/jobs/${id}`)),
  users: (params) => unwrap(apiClient.get('/admin/users', { params })),
  user: (id) => unwrap(apiClient.get(`/admin/users/${id}`)),
  changeRole: (id, payload) => unwrap(apiClient.patch(`/admin/users/${id}/role`, payload)),
  suspendUser: (id, payload) => unwrap(apiClient.post(`/admin/users/${id}/suspend`, payload)),
  unsuspendUser: (id) => unwrap(apiClient.post(`/admin/users/${id}/unsuspend`)),
  forceLogout: (id) => unwrap(apiClient.post(`/admin/users/${id}/force-logout`)),
  forcePasswordReset: (id) => unwrap(apiClient.post(`/admin/users/${id}/force-password-reset`)),
  setLimits: (id, payload) => unwrap(apiClient.patch(`/admin/users/${id}/limits`, payload)),
  setFlags: (id, payload) => unwrap(apiClient.patch(`/admin/users/${id}/flags`, payload)),
  deleteUser: (id, payload) => unwrap(apiClient.delete(`/admin/users/${id}`, { data: payload })),
  restoreUser: (id) => unwrap(apiClient.post(`/admin/users/${id}/restore`)),
  requestSupport: (id, payload) => unwrap(apiClient.post(`/admin/users/${id}/support-access`, payload)),
  revokeSupport: (grantId) => unwrap(apiClient.delete(`/admin/support-access/${grantId}`)),
  supportNotes: (id) => unwrap(apiClient.get(`/admin/support/users/${id}/notes`)),
  supportNote: (id, noteId) => unwrap(apiClient.get(`/admin/support/users/${id}/notes/${noteId}`)),
  reports: (params) => unwrap(apiClient.get('/admin/reports', { params })),
  resolveReport: (id, status) => unwrap(apiClient.patch(`/admin/reports/${id}`, { status })),
  shares: (params) => unwrap(apiClient.get('/admin/shares', { params })),
  revokeShare: (id) => unwrap(apiClient.delete(`/admin/shares/${id}`)),
  auditLogs: (params) => unwrap(apiClient.get('/admin/audit-logs', { params })),
  exportAuditLogs: (params) => apiClient.get('/admin/audit-logs/export', { params, responseType: 'blob' }),
  announcements: (params) => unwrap(apiClient.get('/admin/announcements', { params })),
  createAnnouncement: (payload) => unwrap(apiClient.post('/admin/announcements', payload)),
  updateAnnouncement: (id, payload) => unwrap(apiClient.patch(`/admin/announcements/${id}`, payload)),
  deleteAnnouncement: (id) => unwrap(apiClient.delete(`/admin/announcements/${id}`)),
  settings: () => unwrap(apiClient.get('/admin/settings')),
  updateSettings: (payload) => unwrap(apiClient.patch('/admin/settings', payload)),
};

export const getActiveAnnouncements = () => unwrap(apiClient.get('/announcements/active'));
export const getAccessLog = () => unwrap(apiClient.get('/users/me/access-log'));
export default adminApi;
