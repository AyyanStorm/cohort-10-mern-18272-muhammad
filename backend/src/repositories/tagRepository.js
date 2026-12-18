import { db } from '../config/db.js';

function toTag(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    noteCount: Number(row.note_count ?? 0),
  };
}

export const tagRepository = {
  async listForUser(userId) {
    const rows = await db('tags')
      .leftJoin('note_tags', 'note_tags.tag_id', 'tags.id')
      .leftJoin('notes', 'notes.id', 'note_tags.note_id')
      .select(
        'tags.id',
        'tags.name',
        db.raw(
          'COUNT(CASE WHEN notes.deleted_at IS NULL AND notes.archived_at IS NULL THEN note_tags.note_id END) AS note_count',
        ),
      )
      .where('tags.user_id', userId)
      .groupBy('tags.id', 'tags.name')
      .orderBy('tags.name', 'asc');
    return rows.map(toTag);
  },

  async findByIdForUser(userId, tagId) {
    const row = await db('tags')
      .leftJoin('note_tags', 'note_tags.tag_id', 'tags.id')
      .leftJoin('notes', 'notes.id', 'note_tags.note_id')
      .select(
        'tags.id',
        'tags.name',
        db.raw(
          'COUNT(CASE WHEN notes.deleted_at IS NULL AND notes.archived_at IS NULL THEN note_tags.note_id END) AS note_count',
        ),
      )
      .where({ 'tags.id': tagId, 'tags.user_id': userId })
      .groupBy('tags.id', 'tags.name')
      .first();
    return toTag(row);
  },

  // The column collation is case-insensitive, so "Work" finds "work" too.
  async findByNameForUser(userId, name) {
    const row = await db('tags').select('id', 'name').where({ user_id: userId, name }).first();
    return toTag(row);
  },

  async create(userId, name) {
    const [id] = await db('tags').insert({ user_id: userId, name });
    return { id, name, noteCount: 0 };
  },

  async rename(userId, tagId, name) {
    const affected = await db('tags').where({ id: tagId, user_id: userId }).update({ name });
    return affected === 1;
  },

  // note_tags.tag_id is ON DELETE CASCADE, so the links disappear with the tag.
  async remove(userId, tagId) {
    return db('tags').where({ id: tagId, user_id: userId }).del();
  },

  async tagsForNote(noteId) {
    const rows = await db('note_tags')
      .join('tags', 'tags.id', 'note_tags.tag_id')
      .select('tags.id', 'tags.name')
      .where('note_tags.note_id', noteId)
      .orderBy('tags.name', 'asc');
    return rows.map((row) => ({ id: row.id, name: row.name }));
  },

  async attach(noteId, tagId) {
    await db('note_tags').insert({ note_id: noteId, tag_id: tagId }).onConflict(['note_id', 'tag_id']).ignore();
  },

  async detach(noteId, tagId) {
    return db('note_tags').where({ note_id: noteId, tag_id: tagId }).del();
  },
};

export default tagRepository;
