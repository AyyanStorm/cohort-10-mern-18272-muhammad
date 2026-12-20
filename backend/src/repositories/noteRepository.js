import { db } from '../config/db.js';
import { buildBooleanSearch } from '../utils/searchQuery.js';

const COLUMNS = [
  'notes.id',
  'notes.user_id',
  'notes.title',
  'notes.content',
  'notes.folder_id',
  'notes.is_pinned',
  'notes.is_favorite',
  'notes.lock_password_hash',
  'notes.archived_at',
  'notes.deleted_at',
  'notes.created_at',
  'notes.updated_at',
];

const SORTS = {
  updated: ['notes.updated_at', 'desc'],
  newest: ['notes.created_at', 'desc'],
  oldest: ['notes.created_at', 'asc'],
  title: ['notes.title', 'asc'],
  title_desc: ['notes.title', 'desc'],
};

const ACTIVE_VIEWS = new Set(['all', 'recent', 'pinned', 'favorites']);

function escapeLike(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function toNote(row) {
  if (!row) return null;
  const { is_pinned, is_favorite, lock_password_hash, ...rest } = row;
  return {
    ...rest,
    pinned: Boolean(is_pinned),
    favorite: Boolean(is_favorite),
    locked: Boolean(lock_password_hash),
  };
}

function applyFilters(query, { search, from, to, tag, category, view = 'all' }, userId) {
  if (view === 'trash') {
    query.whereNotNull('notes.deleted_at');
  } else {
    query.whereNull('notes.deleted_at');
    if (view === 'archive') {
      query.whereNotNull('notes.archived_at');
    } else {
      query.whereNull('notes.archived_at');
      if (view === 'pinned') query.andWhere('notes.is_pinned', true);
      if (view === 'favorites') query.andWhere('notes.is_favorite', true);
    }
  }

  if (search) {
    const term = search.trim();
    const booleanQuery = buildBooleanSearch(term);
    const like = `%${escapeLike(term)}%`;

    // Search matches the indexed title/content (ngram FULLTEXT), plus category
    // names and tag names via indexed foreign-key lookups. The ORs are grouped
    // so the user_id and state filters above still apply to every branch.
    query.where(function searchGroup() {
      if (booleanQuery) {
        this.whereRaw('MATCH(notes.title, notes.content) AGAINST (? IN BOOLEAN MODE)', [
          booleanQuery,
        ]);
      } else {
        // Operators/1-character input cannot match the ngram index; only a
        // category or tag name can still match it through LIKE.
        this.whereRaw('1 = 0');
      }

      this.orWhereExists(function categorySearch() {
        this.select(db.raw('1'))
          .from('folders')
          .whereRaw('folders.id = notes.folder_id')
          .andWhere('folders.user_id', userId)
          .andWhereRaw("folders.name LIKE ? ESCAPE '\\\\'", [like]);
      });

      this.orWhereExists(function tagSearch() {
        this.select(db.raw('1'))
          .from('note_tags')
          .join('tags', 'tags.id', 'note_tags.tag_id')
          .whereRaw('note_tags.note_id = notes.id')
          .andWhere('tags.user_id', userId)
          .andWhereRaw("tags.name LIKE ? ESCAPE '\\\\'", [like]);
      });
    });
  }

  if (tag) {
    // Join through tags so a tag id belonging to another user matches nothing.
    query.whereExists(function tagFilter() {
      this.select(db.raw('1'))
        .from('note_tags')
        .join('tags', 'tags.id', 'note_tags.tag_id')
        .whereRaw('note_tags.note_id = notes.id')
        .andWhere('note_tags.tag_id', tag)
        .andWhere('tags.user_id', userId);
    });
  }

  if (category) {
    query.whereExists(function categoryFilter() {
      this.select(db.raw('1'))
        .from('folders')
        .whereRaw('folders.id = notes.folder_id')
        .andWhere('folders.id', category)
        .andWhere('folders.user_id', userId);
    });
  }

  if (from) query.andWhere('notes.created_at', '>=', from);
  if (to) query.andWhere('notes.created_at', '<=', to);
  return query;
}

// Folder names are resolved with a second batched lookup rather than a join, so
// the search and date filters above stay unambiguous. `category` mirrors the
// existing `folder` field for the newer UI vocabulary without removing it.
async function attachFolderNames(rows) {
  if (rows.length === 0) return rows;

  const normalized = rows.map(toNote);
  const folderIds = [...new Set(normalized.map((row) => row.folder_id).filter(Boolean))];
  if (folderIds.length === 0) {
    return normalized.map((row) => ({ ...row, folder: null, category: null }));
  }

  const folders = await db('folders').select('id', 'name').whereIn('id', folderIds);
  const names = new Map(folders.map((folder) => [folder.id, folder.name]));

  return normalized.map((row) => {
    const folder = row.folder_id ? names.get(row.folder_id) ?? null : null;
    return { ...row, folder, category: folder };
  });
}

async function attachTags(rows) {
  if (rows.length === 0) return rows;

  const ids = [...new Set(rows.map((row) => row.id))];
  const links = await db('note_tags')
    .join('tags', 'tags.id', 'note_tags.tag_id')
    .select('note_tags.note_id', 'tags.id', 'tags.name', 'tags.color')
    .whereIn('note_tags.note_id', ids)
    .orderBy('tags.name', 'asc');

  const byNote = new Map();
  for (const link of links) {
    const list = byNote.get(link.note_id) ?? [];
    list.push({
      id: link.id,
      name: link.name,
      ...(link.color ? { color: link.color } : {}),
    });
    byNote.set(link.note_id, list);
  }

  return rows.map((row) => ({ ...row, tags: byNote.get(row.id) ?? [] }));
}

async function hydrate(rows) {
  const withFolders = await attachFolderNames(rows);
  return attachTags(withFolders);
}

export const noteRepository = {
  async create({
    userId,
    title,
    content,
    folderId = null,
    contentHash = null,
    pinned = false,
    favorite = false,
  }) {
    const [id] = await db('notes').insert({
      user_id: userId,
      title,
      content,
      folder_id: folderId,
      content_hash: contentHash,
      is_pinned: pinned ? 1 : 0,
      is_favorite: favorite ? 1 : 0,
    });
    return this.findByIdForUser(id, userId);
  },

  // Kept out of COLUMNS so the hash is not part of the notes API payload; the
  // update flow reads it on its own only when deciding whether to queue AI work.
  async hashForUser(id, userId) {
    const row = await db('notes').select('content_hash').where({ id, user_id: userId }).first();
    return row?.content_hash ?? null;
  },

  async lockHashForUser(id, userId) {
    const row = await db('notes').select('lock_password_hash').where({ id, user_id: userId }).first();
    return row?.lock_password_hash ?? null;
  },

  /**
   * Insert up to `notes.length` rows in one statement inside the caller's
   * transaction. MySQL allocates a contiguous id block for a single multi-row
   * INSERT, so the ids can be derived from the first one; a later SELECT with
   * those ids returns the stored rows for the realtime events.
   */
  async insertChunk(trx, userId, notes) {
    if (notes.length === 0) return [];

    const rows = notes.map((note) => ({
      user_id: userId,
      title: note.title,
      content: note.content,
      content_hash: note.contentHash ?? null,
    }));

    const result = await trx('notes').insert(rows);
    const firstId = Number(Array.isArray(result) ? result[0] : result);
    return rows.map((_, index) => firstId + index);
  },

  runInTransaction(fn) {
    return db.transaction(fn);
  },

  // Keyset pagination for the export stream: one index range scan per batch, no
  // OFFSET drift while the user keeps writing. Trashed notes are not exported.
  async pageForExport(userId, { afterId = 0, limit = 500 } = {}) {
    return db('notes')
      .select(['id', 'title', 'content', 'created_at', 'updated_at'])
      .where('user_id', userId)
      .whereNull('deleted_at')
      .andWhere('id', '>', afterId)
      .orderBy('id', 'asc')
      .limit(limit);
  },

  async findByIdsForUser(userId, ids, { includeDeleted = false } = {}) {
    if (ids.length === 0) return [];

    const rows = [];
    for (let index = 0; index < ids.length; index += 1000) {
      const slice = ids.slice(index, index + 1000);
      const query = db('notes').select(COLUMNS).where('user_id', userId).whereIn('id', slice);
      if (!includeDeleted) query.whereNull('deleted_at');
      const chunk = await query;
      rows.push(...chunk);
    }
    const normalized = rows
      .map(toNote)
      .sort((a, b) => a.id - b.id)
      .map((row) => ({ ...row, folder: null, category: null, tags: [] }));
    return normalized;
  },

  // Normal note reads never expose a trashed note. Restore/permanent-delete
  // pass `includeDeleted: true` after checking ownership explicitly.
  async findById(id, { includeDeleted = false } = {}) {
    const query = db('notes').select(COLUMNS).where('notes.id', id);
    if (!includeDeleted) query.whereNull('notes.deleted_at');
    const row = await query.first();
    if (!row) return row;
    const [hydrated] = await hydrate([row]);
    return hydrated;
  },

  async findByIdForUser(id, userId, { includeDeleted = false } = {}) {
    const query = db('notes').select(COLUMNS).where({
      'notes.id': id,
      'notes.user_id': userId,
    });
    if (!includeDeleted) query.whereNull('notes.deleted_at');
    const row = await query.first();
    if (!row) return row;
    const [hydrated] = await hydrate([row]);
    return hydrated;
  },

  async listForUser(userId, filters) {
    const { page = 1, limit = 20, sort = 'updated', view = 'all' } = filters;
    const base = applyFilters(db('notes').where('notes.user_id', userId), filters, userId);

    const [{ total }] = await base.clone().count({ total: 'notes.id' });
    const [column, direction] = SORTS[sort] || SORTS.updated;

    const ordered = base.clone().select(COLUMNS);
    // Pinned notes float above the rest only in the working views (All Notes,
    // Recently Updated, Pinned). The selected sort still orders each group.
    if (ACTIVE_VIEWS.has(view)) ordered.orderBy('notes.is_pinned', 'desc');
    ordered.orderBy(column, direction).orderBy('notes.id', 'desc');

    const rows = await ordered.limit(limit).offset((page - 1) * limit);
    return { rows: await hydrate(rows), total: Number(total) };
  },

  async countsForUser(userId) {
    const row = await db('notes')
      .where({ user_id: userId })
      .select(
        db.raw('SUM(deleted_at IS NULL AND archived_at IS NULL) AS active_count'),
        db.raw('SUM(deleted_at IS NULL AND archived_at IS NULL AND is_pinned = 1) AS pinned_count'),
        db.raw('SUM(deleted_at IS NULL AND archived_at IS NULL AND is_favorite = 1) AS favorite_count'),
        db.raw('SUM(deleted_at IS NULL AND archived_at IS NOT NULL) AS archive_count'),
        db.raw('SUM(deleted_at IS NOT NULL) AS trash_count'),
      )
      .first();

    const active = Number(row?.active_count ?? 0);
    return {
      all: active,
      recent: active,
      pinned: Number(row?.pinned_count ?? 0),
      favorites: Number(row?.favorite_count ?? 0),
      archive: Number(row?.archive_count ?? 0),
      trash: Number(row?.trash_count ?? 0),
    };
  },

  // Used for import de-duplication: trashed notes should not block re-import.
  async allForUser(userId) {
    const rows = await db('notes')
      .select(COLUMNS)
      .where('notes.user_id', userId)
      .whereNull('notes.deleted_at')
      .orderBy('notes.created_at', 'asc');
    return hydrate(rows);
  },

  async updateForUser(id, userId, patch) {
    const affected = await db('notes')
      .where({ id, user_id: userId })
      .whereNull('deleted_at')
      .update(patch);
    if (!affected) return null;
    return this.findByIdForUser(id, userId);
  },

  async softDeleteForUser(id, userId, updatedAt = null) {
    const patch = { deleted_at: db.fn.now() };
    if (updatedAt) patch.updated_at = updatedAt;
    return db('notes').where({ id, user_id: userId }).whereNull('deleted_at').update(patch);
  },

  async restoreForUser(id, userId, updatedAt = null) {
    const patch = { deleted_at: null };
    if (updatedAt) patch.updated_at = updatedAt;
    return db('notes').where({ id, user_id: userId }).whereNotNull('deleted_at').update(patch);
  },

  // Permanent delete (row + cascade). Trash cleanup and explicit permanent
  // deletion use this; the normal DELETE endpoint only soft-deletes.
  async deleteForUser(id, userId) {
    return db('notes').where({ id, user_id: userId }).del();
  },
};

export default noteRepository;
