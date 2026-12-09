// In the Docker setup nginx proxies /api to the backend, so a relative base
// works for both local dev and production. Override with VITE_API_URL if the
// API lives on another origin.
const BASE = import.meta.env.VITE_API_URL ?? '';

async function request(path, options = {}) {
  const response = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = await response.json();
      if (body?.error) message = body.error;
    } catch {
      // Non-JSON error body: keep the status message.
    }
    throw new Error(message);
  }

  return response.status === 204 ? null : response.json();
}

export const fetchItems = () => request('/api/items');

export const fetchHealth = () => request('/api/health');

export const createItem = (payload) =>
  request('/api/items', { method: 'POST', body: JSON.stringify(payload) });

export const toggleItem = (item) =>
  request(`/api/items/${item.id}`, {
    method: 'PUT',
    body: JSON.stringify({ completed: !item.completed }),
  });

export const deleteItem = (id) => request(`/api/items/${id}`, { method: 'DELETE' });
