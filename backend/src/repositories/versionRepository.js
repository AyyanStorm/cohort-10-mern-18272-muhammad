import { db } from '../config/db.js';

const MAX_VERSIONS_PER_NOTE = 50;

const COLUMNS = [
  'id',
  'note_id',
  'user_id',
  'title',
  'content',
  'folder',
  'created_at',
];

function toIso(value) {
  if (!value) return value;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value).replace(' ', 'T') + (String(value).includes('T') ? '' : 'Z'));
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function toDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    noteId: row.note_id,
    title: row.title ?? '',
    content: row.content ?? '',
    folder: row.folder ?? '',
    createdAt: toIso(row.created_at),
  };
}

async function createForNote({ noteId, userId, title, content, folder }, database = db) {
  const [id] = await database('note_versions').insert({
    note_id: noteId,
    user_id: userId,
    title: title ?? '',
    content: content ?? '',
    folder: folder || null,
  });
  // Prune old snapshots without loading them; derived table keeps MySQL happy
  // with the target table in a subquery.
  await database.raw(
    `DELETE FROM note_versions
     WHERE note_id = ?
       AND id NOT IN (
         SELECT id FROM (
           SELECT id FROM note_versions WHERE note_id = ? ORDER BY created_at DESC, id DESC LIMIT ?
         ) AS kept
       )`,
    [noteId, noteId, MAX_VERSIONS_PER_NOTE],
  );
  return id;
}

async function listForNote(noteId, userId, limit = MAX_VERSIONS_PER_NOTE) {
  const rows = await db('note_versions')
    .select(COLUMNS)
    .where({ note_id: noteId, user_id: userId })
    .orderBy('created_at', 'desc')
    .orderBy('id', 'desc')
    .limit(Math.min(limit, MAX_VERSIONS_PER_NOTE));
  return rows.map(toDto);
}

async function findByIdForNote(id, noteId, userId, database = db) {
  const row = await database('note_versions')
    .select(COLUMNS)
    .where({ id, note_id: noteId, user_id: userId })
    .first();
  return toDto(row);
}

async function removeForNote(noteId, database = db) {
  return database('note_versions').where({ note_id: noteId }).del();
}

export const versionRepository = {
  MAX_VERSIONS_PER_NOTE,
  createForNote,
  listForNote,
  findByIdForNote,
  removeForNote,
};

export default versionRepository;
