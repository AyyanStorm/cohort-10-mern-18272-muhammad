import { db } from '../config/db.js';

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
    const rows = await db('note_templates')
      .select(COLUMNS)
      .where({ user_id: userId })
      .orderBy('updated_at', 'desc')
      .orderBy('id', 'desc');
    return rows.map(toDto);
  },

  async countForUser(userId) {
    const [row] = await db('note_templates').where({ user_id: userId }).count({ total: 'id' });
    return Number(row?.total ?? 0);
  },

  async findByIdForUser(id, userId) {
    const row = await db('note_templates').select(COLUMNS).where({ id, user_id: userId }).first();
    return toDto(row);
  },

  async create({ userId, name, title, content }) {
    const [id] = await db('note_templates').insert({
      user_id: userId,
      name,
      title,
      content,
    });
    return this.findByIdForUser(id, userId);
  },

  async updateForUser(id, userId, patch) {
    const affected = await db('note_templates')
      .where({ id, user_id: userId })
      .update({ ...patch, updated_at: db.fn.now() });
    if (!affected) return null;
    return this.findByIdForUser(id, userId);
  },

  async deleteForUser(id, userId) {
    return db('note_templates').where({ id, user_id: userId }).del();
  },
};

export default templateRepository;
