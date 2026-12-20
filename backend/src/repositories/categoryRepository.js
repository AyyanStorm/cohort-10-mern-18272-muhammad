import { db } from '../config/db.js';

function toCategory(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    parentId: row.parent_id ?? null,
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
        'folders.parent_id',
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
        'folders.parent_id',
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
    const row = await db('folders')
      .select('id', 'name', 'parent_id')
      .where({ user_id: userId, name })
      .first();
    if (!row) return null;
    return { id: row.id, name: row.name, parentId: row.parent_id ?? null, noteCount: 0 };
  },

  async create(userId, name, parentId = null) {
    const [id] = await db('folders').insert({ user_id: userId, name, parent_id: parentId });
    return { id, name, parentId: parentId ?? null, noteCount: 0 };
  },

  async update(userId, categoryId, patch) {
    const data = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.parentId !== undefined) data.parent_id = patch.parentId;
    if (Object.keys(data).length === 0) return false;
    const affected = await db('folders')
      .where({ id: categoryId, user_id: userId })
      .update(data);
    return affected === 1;
  },

  async rename(userId, categoryId, name) {
    return this.update(userId, categoryId, { name });
  },

  async remove(userId, categoryId) {
    return db('folders').where({ id: categoryId, user_id: userId }).del();
  },
};

export default categoryRepository;
