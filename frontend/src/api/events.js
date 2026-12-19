import apiClient from './client.js';

export async function listEvents(params = {}) {
  const response = await apiClient.get('/events', { params });
  return response.data.data;
}

export async function getUpcomingEvents(params = {}) {
  const response = await apiClient.get('/events/upcoming', { params });
  return response.data.data;
}

export async function getEvent(id) {
  const response = await apiClient.get(`/events/${id}`);
  return response.data.data.event;
}

export async function createEvent(payload) {
  const response = await apiClient.post('/events', payload);
  return response.data.data.event;
}

export async function updateEvent(id, payload) {
  const response = await apiClient.patch(`/events/${id}`, payload);
  return response.data.data.event;
}

export async function deleteEvent(id) {
  await apiClient.delete(`/events/${id}`);
}
