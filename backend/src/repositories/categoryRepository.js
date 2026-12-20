import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

function toCategory(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    parentId: row.parent_id ?? null,
    color: row.color ?? null,
    icon: row.icon ?? null,
    cover: row.cover ?? null,
    pinned: Boolean(row.pinned),
    favorite: Boolean(row.favorite),
    noteCount: Number(row.note_count ?? 0),
  };
}

const CATEGORY_COLUMNS = [
  'folders.id',
  'folders.name',
  'folders.parent_id',
  'folders.color',
  'folders.icon',
  'folders.cover',
  'folders.pinned',
  'folders.favorite',
];

// Categories are backed by the existing `folders` table so every folder already
// attached to a note becomes a category with its data untouched.
export const categoryRepository = {
  async listForUser(userId) {
    const query = db('folders')
      .select(
        ...CATEGORY_COLUMNS,
        db('notes')
          .count('notes.id')
          .whereRaw('notes.folder_id = folders.id')
          .whereNull('notes.deleted_at')
          .whereNull('notes.archived_at')
          .as('note_count'),
      )
      .where('folders.user_id', userId);
    scopeWorkspace(query, 'folders');
    const rows = await query.orderBy('folders.name', 'asc');
    return rows.map(toCategory);
  },

  async findByIdForUser(userId, categoryId) {
    const query = db('folders')
      .select(
        ...CATEGORY_COLUMNS,
        db('notes')
          .count('notes.id')
          .whereRaw('notes.folder_id = folders.id')
          .whereNull('notes.deleted_at')
          .whereNull('notes.archived_at')
          .as('note_count'),
      )
      .where({ 'folders.id': categoryId, 'folders.user_id': userId });
    scopeWorkspace(query, 'folders');
    const row = await query.first();
    return toCategory(row);
  },

  async findByNameForUser(userId, name) {
    const query = db('folders')
      .select('id', 'name', 'parent_id', 'color', 'icon', 'cover', 'pinned', 'favorite')
      .where({ user_id: userId, name });
    scopeWorkspace(query, 'folders');
    const row = await query.first();
    if (!row) return null;
    return toCategory({ ...row, note_count: 0 });
  },

  async create(
    userId,
    name,
    parentId = null,
    { color = null, icon = null, cover = null, pinned = false, favorite = false } = {},
  ) {
    const [id] = await db('folders').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      parent_id: parentId,
      color,
      icon,
      cover,
      pinned,
      favorite,
    });
    return {
      id,
      name,
      parentId: parentId ?? null,
      color: color ?? null,
      icon: icon ?? null,
      cover: cover ?? null,
      pinned: Boolean(pinned),
      favorite: Boolean(favorite),
      noteCount: 0,
    };
  },

  async update(userId, categoryId, patch) {
    const data = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.parentId !== undefined) data.parent_id = patch.parentId;
    if (patch.color !== undefined) data.color = patch.color;
    if (patch.icon !== undefined) data.icon = patch.icon;
    if (patch.cover !== undefined) data.cover = patch.cover;
    if (patch.pinned !== undefined) data.pinned = patch.pinned;
    if (patch.favorite !== undefined) data.favorite = patch.favorite;
    if (Object.keys(data).length === 0) return false;
    const query = db('folders').where({ id: categoryId, user_id: userId });
    scopeWorkspace(query, 'folders');
    const affected = await query.update(data);
    return affected === 1;
  },

  async rename(userId, categoryId, name) {
    return this.update(userId, categoryId, { name });
  },

  async remove(userId, categoryId) {
    const query = db('folders').where({ id: categoryId, user_id: userId });
    scopeWorkspace(query, 'folders');
    return query.del();
  },
};

export default categoryRepository;
