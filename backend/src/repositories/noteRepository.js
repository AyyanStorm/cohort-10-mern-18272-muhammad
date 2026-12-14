import { db } from '../config/db.js';
import { buildBooleanSearch } from '../utils/searchQuery.js';

const COLUMNS = [
  'id',
  'user_id',
  'title',
  'content',
  'folder_id',
  'created_at',
  'updated_at',
];

const SORTS = {
  newest: ['created_at', 'desc'],
  oldest: ['created_at', 'asc'],
  title: ['title', 'asc'],
  updated: ['updated_at', 'desc'],
};

function applyFilters(query, { search, from, to }) {
  if (search) {
    // The ngram full-text index handles partial words; no LIKE fallback is
    // needed, and skipping it keeps every search on an index instead of a scan.
    const booleanQuery = buildBooleanSearch(search);
    if (booleanQuery) {
      query.whereRaw('MATCH(title, content) AGAINST (? IN BOOLEAN MODE)', [booleanQuery]);
    }
  }
  if (from) query.andWhere('created_at', '>=', from);
  if (to) query.andWhere('created_at', '<=', to);
  return query;
}

// Folder names are resolved with a second batched lookup rather than a join, so
// the search and date filters above stay unambiguous.
async function attachFolderNames(rows) {
  if (rows.length === 0) return rows;

  const folderIds = [...new Set(rows.map((row) => row.folder_id).filter(Boolean))];
  if (folderIds.length === 0) {
    return rows.map((row) => ({ ...row, folder: null }));
  }

  const folders = await db('folders').select('id', 'name').whereIn('id', folderIds);
  const names = new Map(folders.map((folder) => [folder.id, folder.name]));

  return rows.map((row) => ({
    ...row,
    folder: row.folder_id ? names.get(row.folder_id) ?? null : null,
  }));
}

export const noteRepository = {
  async create({ userId, title, content, folderId = null, contentHash = null }) {
    const [id] = await db('notes').insert({
      user_id: userId,
      title,
      content,
      folder_id: folderId,
      content_hash: contentHash,
    });
    return this.findByIdForUser(id, userId);
  },

  // Kept out of COLUMNS so the hash is not part of the notes API payload; the
  // update flow reads it on its own only when deciding whether to queue AI work.
  async hashForUser(id, userId) {
    const row = await db('notes').select('content_hash').where({ id, user_id: userId }).first();
    return row?.content_hash ?? null;
  },

  async insertMany(userId, notes) {
    if (notes.length === 0) return [];

    const ids = await db.transaction(async (trx) => {
      const inserted = [];
      for (const note of notes) {
        const [id] = await trx('notes').insert({
          user_id: userId,
          title: note.title,
          content: note.content,
        });
        inserted.push(id);
      }
      return inserted;
    });

    const rows = await db('notes').select(COLUMNS).whereIn('id', ids).orderBy('id', 'asc');
    return attachFolderNames(rows);
  },

  async findById(id) {
    const row = await db('notes').select(COLUMNS).where({ id }).first();
    if (!row) return row;
    const [withFolder] = await attachFolderNames([row]);
    return withFolder;
  },

  async findByIdForUser(id, userId) {
    const row = await db('notes').select(COLUMNS).where({ id, user_id: userId }).first();
    if (!row) return row;
    const [withFolder] = await attachFolderNames([row]);
    return withFolder;
  },

  async listForUser(userId, filters) {
    const { page = 1, limit = 20, sort = 'newest' } = filters;
    const base = applyFilters(db('notes').where('user_id', userId), filters);

    const [{ total }] = await base.clone().count({ total: 'id' });
    const [column, direction] = SORTS[sort] || SORTS.newest;

    const rows = await base
      .clone()
      .select(COLUMNS)
      .orderBy(column, direction)
      .limit(limit)
      .offset((page - 1) * limit);

    return { rows: await attachFolderNames(rows), total: Number(total) };
  },

  async allForUser(userId) {
    const rows = await db('notes')
      .select(COLUMNS)
      .where('user_id', userId)
      .orderBy('created_at', 'asc');
    return attachFolderNames(rows);
  },

  async updateForUser(id, userId, patch) {
    const affected = await db('notes').where({ id, user_id: userId }).update(patch);
    if (!affected) return null;
    return this.findByIdForUser(id, userId);
  },

  async deleteForUser(id, userId) {
    return db('notes').where({ id, user_id: userId }).del();
  },
};

export default noteRepository;
