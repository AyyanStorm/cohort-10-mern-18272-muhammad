import apiClient from './client.js';

function filenameFromDisposition(header, fallback) {
  const match = /filename="?([^"]+)"?/i.exec(header || '');
  return match?.[1] || fallback;
}

export async function exportWorkspace() {
  const response = await apiClient.get('/data/export', { responseType: 'blob' });
  return {
    blob: response.data,
    filename: filenameFromDisposition(response.headers['content-disposition'], `memospace-backup-${new Date().toISOString().slice(0, 10)}.zip`),
  };
}

function toForm(file) {
  const formData = new FormData();
  formData.append('file', file);
  return formData;
}

export async function previewImport(file) {
  const response = await apiClient.post('/data/import/preview', toForm(file));
  return response.data.data;
}

export async function applyImport(file) {
  const response = await apiClient.post('/data/import/apply', toForm(file));
  return response.data.data;
}

export async function listImportJobs() {
  const response = await apiClient.get('/data/import/jobs');
  return response.data.data.jobs ?? [];
}
