import noteService from '../services/noteService.js';
import taskService from '../services/taskService.js';

export function info(req, res) {
  return res.json({
    success: true,
    data: {
      name: 'MemoSpace Public API',
      version: 'v1',
      authentication: 'Send X-API-Key: msk_… or Authorization: Bearer msk_…',
      scopes: ['profile:read', 'notes:read', 'notes:write', 'tasks:read', 'tasks:write'],
      endpoints: [
        'GET /api/v1/notes', 'POST /api/v1/notes', 'GET /api/v1/notes/:id', 'PUT /api/v1/notes/:id', 'DELETE /api/v1/notes/:id',
        'GET /api/v1/tasks', 'POST /api/v1/tasks', 'GET /api/v1/tasks/:id', 'PUT /api/v1/tasks/:id', 'DELETE /api/v1/tasks/:id',
        'GET /api/v1/me',
      ],
      webhooks: { events: ['note.created', 'note.updated', 'note.deleted', 'task.created', 'task.updated', 'task.deleted'], signature: 'X-MemoSpace-Signature: t=<unix>,v1=<hmac-sha256 hex of "t.body">' },
      docs: 'docs/PUBLIC_API.md',
    },
  });
}

export function me(req, res) {
  return res.json({
    success: true,
    data: { id: req.apiKey.user.id, name: req.apiKey.user.name, scopes: req.apiKey.scopes, keyPrefix: req.apiKey.keyPrefix },
  });
}

export async function listNotes(req, res) {
  return res.json({ success: true, data: await noteService.list(req.apiKey.user.id, req.query) });
}

export async function createNote(req, res) {
  const note = await noteService.create(req.apiKey.user.id, req.body);
  return res.status(201).json({ success: true, data: { note } });
}

export async function getNote(req, res) {
  const note = await noteService.get(req.apiKey.user.id, Number(req.params.id));
  return res.json({ success: true, data: { note } });
}

export async function updateNote(req, res) {
  const note = await noteService.update(req.apiKey.user.id, Number(req.params.id), req.body);
  return res.json({ success: true, data: { note } });
}

export async function deleteNote(req, res) {
  await noteService.remove(req.apiKey.user.id, Number(req.params.id));
  return res.json({ success: true, data: { id: Number(req.params.id), deleted: true } });
}

export async function listTasks(req, res) {
  return res.json({ success: true, data: await taskService.list(req.apiKey.user.id, req.query) });
}

export async function createTask(req, res) {
  const task = await taskService.create(req.apiKey.user.id, req.body);
  return res.status(201).json({ success: true, data: { task } });
}

export async function getTask(req, res) {
  const task = await taskService.get(req.apiKey.user.id, Number(req.params.id));
  return res.json({ success: true, data: { task } });
}

export async function updateTask(req, res) {
  const task = await taskService.update(req.apiKey.user.id, Number(req.params.id), req.body);
  return res.json({ success: true, data: { task } });
}

export async function deleteTask(req, res) {
  await taskService.remove(req.apiKey.user.id, Number(req.params.id));
  return res.json({ success: true, data: { id: Number(req.params.id), deleted: true } });
}
