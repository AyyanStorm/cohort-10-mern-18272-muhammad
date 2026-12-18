import { db } from '../config/db.js';

function toCategory(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    noteCount: Number(row.note_count ?? 0),
  };
}

// Categories are backed by the existing `folders` table so every folder already
// attached to a note becomes a category with its data untouched.
export const categoryRepository = {
  async listForUser(userId) {
    const rows = await db('folders')
      .select(
        'folders.id',
        'folders.name',
        db('notes')
          .count('notes.id')
          .whereRaw('notes.folder_id = folders.id')
          .whereNull('notes.deleted_at')
          .whereNull('notes.archived_at')
          .as('note_count'),
      )
      .where('folders.user_id', userId)
      .orderBy('folders.name', 'asc');
    return rows.map(toCategory);
  },

  async findByIdForUser(userId, categoryId) {
    const row = await db('folders')
      .select(
        'folders.id',
        'folders.name',
        db('notes')
          .count('notes.id')
          .whereRaw('notes.folder_id = folders.id')
          .whereNull('notes.deleted_at')
          .whereNull('notes.archived_at')
          .as('note_count'),
      )
      .where({ 'folders.id': categoryId, 'folders.user_id': userId })
      .first();
    return toCategory(row);
  },

  async findByNameForUser(userId, name) {
    const row = await db('folders').select('id', 'name').where({ user_id: userId, name }).first();
    if (!row) return null;
    return { id: row.id, name: row.name, noteCount: 0 };
  },

  async create(userId, name) {
    const [id] = await db('folders').insert({ user_id: userId, name });
    return { id, name, noteCount: 0 };
  },

  async rename(userId, categoryId, name) {
    const affected = await db('folders')
      .where({ id: categoryId, user_id: userId })
      .update({ name });
    return affected === 1;
  },

  async remove(userId, categoryId) {
    return db('folders').where({ id: categoryId, user_id: userId }).del();
  },
};

export default categoryRepository;
