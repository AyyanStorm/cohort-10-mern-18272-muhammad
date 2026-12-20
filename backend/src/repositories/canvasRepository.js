import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const COLUMNS = ['id', 'user_id', 'workspace_id', 'name', 'description', 'data_json', 'project_id', 'note_id', 'created_at', 'updated_at'];

function parseData(value) {
  if (!value) return { nodes: [], edges: [] };
  try {
    const data = typeof value === 'string' ? JSON.parse(value) : value;
    return {
      nodes: Array.isArray(data?.nodes) ? data.nodes : [],
      edges: Array.isArray(data?.edges) ? data.edges : [],
    };
  } catch {
    return { nodes: [], edges: [] };
  }
}

function toDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    data: parseData(row.data_json),
    projectId: row.project_id ?? null,
    noteId: row.note_id ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const canvasRepository = {
  async listForUser(userId) {
    const query = db('canvases').select(COLUMNS).where({ user_id: userId });
    scopeWorkspace(query, 'canvases');
    const rows = await query.orderBy('updated_at', 'desc').orderBy('id', 'desc');
    return rows.map(toDto);
  },

  async findByIdForUser(id, userId) {
    const query = db('canvases').select(COLUMNS).where({ id, user_id: userId });
    scopeWorkspace(query, 'canvases');
    return toDto(await query.first());
  },

  async create({ userId, name, description = '', data = {}, projectId = null, noteId = null }) {
    const [id] = await db('canvases').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      description: description || null,
      data_json: JSON.stringify(data),
      project_id: projectId,
      note_id: noteId,
    });
    return this.findByIdForUser(id, userId);
  },

  async updateForUser(id, userId, patch) {
    const data = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.description !== undefined) data.description = patch.description || null;
    if (patch.data !== undefined) data.data_json = JSON.stringify(patch.data ?? { nodes: [], edges: [] });
    if (patch.projectId !== undefined) data.project_id = patch.projectId;
    if (patch.noteId !== undefined) data.note_id = patch.noteId;
    if (Object.keys(data).length === 0) return this.findByIdForUser(id, userId);
    data.updated_at = db.fn.now();
    const query = db('canvases').where({ id, user_id: userId });
    scopeWorkspace(query, 'canvases');
    await query.update(data);
    return this.findByIdForUser(id, userId);
  },

  async removeForUser(id, userId) {
    const query = db('canvases').where({ id, user_id: userId });
    scopeWorkspace(query, 'canvases');
    return query.del();
  },
};

export default canvasRepository;
