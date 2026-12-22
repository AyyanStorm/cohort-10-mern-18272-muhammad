import apiClient from './client.js';

const unwrap = (promise) => promise.then((response) => response.data.data);

export const listComments = (noteId) => unwrap(apiClient.get(`/collab/notes/${noteId}/comments`));
export const createComment = (noteId, payload) => unwrap(apiClient.post(`/collab/notes/${noteId}/comments`, payload));
export const deleteComment = (noteId, commentId) => unwrap(apiClient.delete(`/collab/notes/${noteId}/comments/${commentId}`));
export const listSnapshots = (noteId) => unwrap(apiClient.get(`/collab/notes/${noteId}/snapshots`));
export const createSnapshot = (noteId, payload) => unwrap(apiClient.post(`/collab/notes/${noteId}/snapshots`, payload));
export const restoreSnapshot = (noteId, snapshotId) =>
  unwrap(apiClient.post(`/collab/notes/${noteId}/snapshots/${snapshotId}/restore`));
