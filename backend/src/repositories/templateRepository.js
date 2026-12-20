import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const COLUMNS = ['id', 'user_id', 'name', 'title', 'content', 'created_at', 'updated_at'];

function toDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    title: row.title ?? '',
    content: row.content ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const templateRepository = {
  async listForUser(userId) {
    const query = db('note_templates')
      .select(COLUMNS)
      .where({ user_id: userId });
    scopeWorkspace(query, 'note_templates');
    const rows = await query.orderBy('updated_at', 'desc').orderBy('id', 'desc');
    return rows.map(toDto);
  },

  async countForUser(userId) {
    const query = db('note_templates').where({ user_id: userId });
    scopeWorkspace(query, 'note_templates');
    const [row] = await query.count({ total: 'id' });
    return Number(row?.total ?? 0);
  },

  async findByIdForUser(id, userId) {
    const query = db('note_templates').select(COLUMNS).where({ id, user_id: userId });
    scopeWorkspace(query, 'note_templates');
    const row = await query.first();
    return toDto(row);
  },

  async create({ userId, name, title, content }) {
    const [id] = await db('note_templates').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      title,
      content,
    });
    return this.findByIdForUser(id, userId);
  },

  async updateForUser(id, userId, patch) {
    const query = db('note_templates').where({ id, user_id: userId });
    scopeWorkspace(query, 'note_templates');
    const affected = await query.update({ ...patch, updated_at: db.fn.now() });
    if (!affected) return null;
    return this.findByIdForUser(id, userId);
  },

  async deleteForUser(id, userId) {
    const query = db('note_templates').where({ id, user_id: userId });
    scopeWorkspace(query, 'note_templates');
    return query.del();
  },
};

export default templateRepository;
