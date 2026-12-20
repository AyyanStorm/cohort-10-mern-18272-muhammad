import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

function toTag(row) {
  if (!row) return null;
  const tag = {
    id: row.id,
    name: row.name,
    noteCount: Number(row.note_count ?? 0),
  };
  if (row.color) tag.color = row.color;
  if (row.parent_id != null) tag.parentId = row.parent_id;
  return tag;
}

export const tagRepository = {
  async listForUser(userId) {
    const query = db('tags')
      .leftJoin('note_tags', 'note_tags.tag_id', 'tags.id')
      .leftJoin('notes', 'notes.id', 'note_tags.note_id')
      .select(
        'tags.id',
        'tags.name',
        'tags.color',
        'tags.parent_id',
        db.raw(
          'COUNT(CASE WHEN notes.deleted_at IS NULL AND notes.archived_at IS NULL THEN note_tags.note_id END) AS note_count',
        ),
      )
      .where('tags.user_id', userId);
    scopeWorkspace(query, 'tags');
    const rows = await query
      .groupBy('tags.id', 'tags.name', 'tags.color', 'tags.parent_id')
      .orderBy('tags.name', 'asc');
    return rows.map(toTag);
  },

  async findByIdForUser(userId, tagId) {
    const query = db('tags')
      .leftJoin('note_tags', 'note_tags.tag_id', 'tags.id')
      .leftJoin('notes', 'notes.id', 'note_tags.note_id')
      .select(
        'tags.id',
        'tags.name',
        'tags.color',
        'tags.parent_id',
        db.raw(
          'COUNT(CASE WHEN notes.deleted_at IS NULL AND notes.archived_at IS NULL THEN note_tags.note_id END) AS note_count',
        ),
      )
      .where({ 'tags.id': tagId, 'tags.user_id': userId });
    scopeWorkspace(query, 'tags');
    const row = await query
      .groupBy('tags.id', 'tags.name', 'tags.color', 'tags.parent_id')
      .first();
    return toTag(row);
  },

  // The column collation is case-insensitive, so "Work" finds "work" too.
  async findByNameForUser(userId, name) {
    const query = db('tags')
      .select('id', 'name', 'color', 'parent_id')
      .where({ user_id: userId, name });
    scopeWorkspace(query, 'tags');
    const row = await query.first();
    return toTag(row);
  },

  async create(userId, name, color = null, parentId = null) {
    const [id] = await db('tags').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      color,
      parent_id: parentId ?? null,
    });
    return {
      id,
      name,
      noteCount: 0,
      ...(color ? { color } : {}),
      ...(parentId != null ? { parentId } : {}),
    };
  },

  async update(userId, tagId, patch) {
    const data = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.color !== undefined) data.color = patch.color;
    if (patch.parentId !== undefined) data.parent_id = patch.parentId;
    if (Object.keys(data).length === 0) return false;
    const query = db('tags').where({ id: tagId, user_id: userId });
    scopeWorkspace(query, 'tags');
    const affected = await query.update(data);
    return affected === 1;
  },

  async rename(userId, tagId, name) {
    return this.update(userId, tagId, { name });
  },

  // note_tags.tag_id is ON DELETE CASCADE, so the links disappear with the tag.
  async remove(userId, tagId) {
    const query = db('tags').where({ id: tagId, user_id: userId });
    scopeWorkspace(query, 'tags');
    return query.del();
  },

  async tagsForNote(noteId) {
    const rows = await db('note_tags')
      .join('tags', 'tags.id', 'note_tags.tag_id')
      .select('tags.id', 'tags.name', 'tags.color')
      .where('note_tags.note_id', noteId)
      .orderBy('tags.name', 'asc');
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      ...(row.color ? { color: row.color } : {}),
    }));
  },

  async attach(noteId, tagId) {
    await db('note_tags').insert({ note_id: noteId, tag_id: tagId }).onConflict(['note_id', 'tag_id']).ignore();
  },

  async detach(noteId, tagId) {
    return db('note_tags').where({ note_id: noteId, tag_id: tagId }).del();
  },
};

export default tagRepository;
