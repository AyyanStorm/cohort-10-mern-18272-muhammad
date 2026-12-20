import apiClient from './client.js';

export async function listFiles(params = {}) {
  const response = await apiClient.get('/files', { params });
  return response.data.data.files ?? [];
}

export async function extractFileText(id, payload = {}) {
  const response = await apiClient.post(`/files/${id}/extract`, payload);
  return response.data.data;
}

export async function getFileText(id) {
  const response = await apiClient.get(`/files/${id}/text`);
  return response.data.data.text;
}

export async function listFileAnnotations(id) {
  const response = await apiClient.get(`/files/${id}/annotations`);
  return response.data.data.annotations ?? [];
}

export async function createFileAnnotation(id, payload) {
  const response = await apiClient.post(`/files/${id}/annotations`, payload);
  return response.data.data.annotation;
}

export async function deleteFileAnnotation(id, annotationId) {
  const response = await apiClient.delete(`/files/${id}/annotations/${annotationId}`);
  return response.data.data;
}

export async function listFileVersions(id) {
  const response = await apiClient.get(`/files/${id}/versions`);
  return response.data.data.versions ?? [];
}

export async function uploadFileVersion(id, file) {
  const form = new FormData();
  form.append('file', file);
  const response = await apiClient.post(`/files/${id}/versions`, form);
  return response.data.data.attachment;
}

export async function restoreFileVersion(id, versionId) {
  const response = await apiClient.post(`/files/${id}/versions/${versionId}/restore`);
  return response.data.data.attachment;
}

export async function mergePdfFiles(payload) {
  const response = await apiClient.post('/files/merge', payload);
  return response.data.data.attachment;
}

export async function splitPdfFile(id, pages) {
  const response = await apiClient.post(`/files/${id}/split`, { pages });
  return response.data.data.attachments ?? [];
}

export async function rotatePdfFile(id, angle, pages = null) {
  const response = await apiClient.post(`/files/${id}/rotate`, { angle, pages });
  return response.data.data.attachment;
}

export async function bulkDownloadFiles(attachmentIds) {
  const response = await apiClient.post('/files/bulk-download', { attachment_ids: attachmentIds }, { responseType: 'blob' });
  return response.data;
}

export async function searchDocuments(params) {
  const response = await apiClient.get('/searches/documents', { params });
  return response.data.data;
}

export async function sendFileToInbox(id) {
  const response = await apiClient.post(`/files/${id}/to-inbox`);
  return response.data.data.inboxItem;
}
