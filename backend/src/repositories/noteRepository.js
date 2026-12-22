import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';
import { buildBooleanSearch } from '../utils/searchQuery.js';
import {
  hasStructuredOperators,
  parseDateParam,
  parseSearchQuery,
} from '../utils/searchOperators.js';
import {
  fuzzySearchTokens,
  scoreFuzzyNote,
  stripHtml,
  tokenizeWords,
} from '../utils/fuzzy.js';

// Fuzzy matching is a zero-result fallback; keep its in-memory candidate scan
// bounded so a typo never turns into an unbounded full-library scan.
const FUZZY_CANDIDATE_LIMIT = 1000;

const COLUMNS = [
  'notes.id',
  'notes.user_id',
  'notes.workspace_id',
  'notes.title',
  'notes.content',
  'notes.folder_id',
  'notes.is_pinned',
  'notes.is_favorite',
  'notes.color',
  'notes.note_type',
  'notes.note_date',
  'notes.sort_order',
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
    note_type: row.note_type ?? 'note',
    note_date: row.note_date ? String(row.note_date).slice(0, 10) : null,
    pinned: Boolean(is_pinned),
    favorite: Boolean(is_favorite),
    locked: Boolean(lock_password_hash),
  };
}

function applyRange(query, column, range) {
  if (!range) return;
  if (range.fromValue) {
    query.andWhere(column, range.fromInclusive ? '>=' : '>', range.fromValue);
  }
  if (range.toValue) {
    query.andWhere(column, range.toInclusive ? '<=' : '<', range.toValue);
  }
}

function applyTagIdsFilter(query, { tagIds, tagMatch }, userId) {
  const ids = (Array.isArray(tagIds) ? tagIds : String(tagIds ?? '').split(','))
    .map((value) => Number.parseInt(value, 10))
    .filter((value) => Number.isInteger(value) && value > 0)
    .slice(0, 20);
  if (ids.length === 0) return;

  if (tagMatch === 'all') {
    for (const tagId of ids) {
      query.whereExists(function allTagsFilter() {
        this.select(db.raw('1'))
          .from('note_tags')
          .join('tags', 'tags.id', 'note_tags.tag_id')
          .whereRaw('note_tags.note_id = notes.id')
          .andWhere('note_tags.tag_id', tagId)
          .andWhere('tags.user_id', userId);
      });
    }
    return;
  }

  query.whereExists(function anyTagsFilter() {
    this.select(db.raw('1'))
      .from('note_tags')
      .join('tags', 'tags.id', 'note_tags.tag_id')
      .whereRaw('note_tags.note_id = notes.id')
      .whereIn('note_tags.tag_id', ids)
      .andWhere('tags.user_id', userId);
  });
}

function applyFilters(query, filters, userId, { skipText = false } = {}) {
  const {
    search,
    from,
    to,
    updatedFrom,
    updatedTo,
    tag,
    tagIds,
    tagMatch = 'any',
    category,
    view = 'all',
  } = filters;

  const rawSearch = typeof search === 'string' ? search.trim() : '';
  const parsed = rawSearch ? parseSearchQuery(rawSearch) : null;
  const flags = parsed?.flags ?? {};
  const effectiveView = flags.trashed ? 'trash' : flags.archived ? 'archive' : view;

  if (effectiveView === 'trash') {
    query.whereNotNull('notes.deleted_at');
  } else {
    query.whereNull('notes.deleted_at');
    if (effectiveView === 'archive') {
      query.whereNotNull('notes.archived_at');
    } else {
      query.whereNull('notes.archived_at');
      if (effectiveView === 'pinned') query.andWhere('notes.is_pinned', true);
      if (effectiveView === 'favorites') query.andWhere('notes.is_favorite', true);
    }
  }

  if (flags.pinned) query.andWhere('notes.is_pinned', true);
  if (flags.favorite) query.andWhere('notes.is_favorite', true);
  if (flags.locked) query.andWhereNotNull('notes.lock_password_hash');

  if (parsed) {
    if (parsed.text && !skipText) {
      const term = parsed.text;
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
    } else if (!skipText && !hasStructuredOperators(parsed)) {
      // Symbols-only input has nothing searchable in the ngram index.
      query.whereRaw('1 = 0');
    }

    for (const tagName of parsed.tags) {
      query.whereExists(function tagOperatorFilter() {
        this.select(db.raw('1'))
          .from('note_tags')
          .join('tags', 'tags.id', 'note_tags.tag_id')
          .whereRaw('note_tags.note_id = notes.id')
          .andWhere('tags.user_id', userId)
          .andWhereRaw('LOWER(tags.name) = LOWER(?)', [tagName]);
      });
    }

    for (const folderName of parsed.folders) {
      query.whereExists(function folderOperatorFilter() {
        this.select(db.raw('1'))
          .from('folders')
          .whereRaw('folders.id = notes.folder_id')
          .andWhere('folders.user_id', userId)
          .andWhereRaw('LOWER(folders.name) = LOWER(?)', [folderName]);
      });
    }

    applyRange(query, 'notes.created_at', parsed.created);
    applyRange(query, 'notes.updated_at', parsed.updated);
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

  applyTagIdsFilter(query, { tagIds, tagMatch }, userId);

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

  const updatedStart = parseDateParam(updatedFrom, { endOfDay: false });
  const updatedEnd = parseDateParam(updatedTo, { endOfDay: true });
  if (updatedStart) query.andWhere('notes.updated_at', '>=', updatedStart);
  if (updatedEnd) query.andWhere('notes.updated_at', '<=', updatedEnd);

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
    color = null,
    noteType = 'note',
    noteDate = null,
    pinned = false,
    favorite = false,
  }) {
    const maxQuery = db('notes').where('user_id', userId).max({ max_order: 'sort_order' });
    scopeWorkspace(maxQuery, 'notes');
    const maxRow = await maxQuery.first();
    const [id] = await db('notes').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      title,
      content,
      folder_id: folderId,
      content_hash: contentHash,
      color,
      note_type: noteType,
      note_date: noteDate,
      is_pinned: pinned ? 1 : 0,
      is_favorite: favorite ? 1 : 0,
      sort_order: Number(maxRow?.max_order ?? -1) + 1,
    });
    return this.findByIdForUser(id, userId);
  },

  // Kept out of COLUMNS so the hash is not part of the notes API payload; the
  // update flow reads it on its own only when deciding whether to queue AI work.
  async hashForUser(id, userId) {
    const query = db('notes').select('content_hash').where({ id, user_id: userId });
    scopeWorkspace(query, 'notes');
    const row = await query.first();
    return row?.content_hash ?? null;
  },

  async lockHashForUser(id, userId) {
    const query = db('notes').select('lock_password_hash').where({ id, user_id: userId });
    scopeWorkspace(query, 'notes');
    const row = await query.first();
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
      workspace_id: currentWorkspaceId(),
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
    const query = db('notes')
      .select(['id', 'title', 'content', 'created_at', 'updated_at'])
      .where('user_id', userId);
    scopeWorkspace(query, 'notes');
    return query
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
      scopeWorkspace(query, 'notes');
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
    scopeWorkspace(query, 'notes');
    if (!includeDeleted) query.whereNull('notes.deleted_at');
    const row = await query.first();
    if (!row) return row;
    const [hydrated] = await hydrate([row]);
    return hydrated;
  },

  async listForUser(userId, filters) {
    const { page = 1, limit = 20, sort = 'updated', view = 'all' } = filters;
    const viewed = view === 'viewed';
    const base = applyFilters(db('notes').where('notes.user_id', userId), filters, userId);
    if (viewed) {
      base
        .join('note_views', 'note_views.note_id', 'notes.id')
        .andWhere('note_views.user_id', userId);
    }
    scopeWorkspace(base, 'notes');

    const [{ total: exactTotal }] = await base.clone().count({ total: 'notes.id' });
    let total = Number(exactTotal);
    const [column, direction] = SORTS[sort] || SORTS.updated;

    if (total === 0 && typeof filters.search === 'string' && filters.search.trim()) {
      const parsed = parseSearchQuery(filters.search.trim());
      const tokens = fuzzySearchTokens(parsed.text);
      if (tokens.length > 0) {
        const candidateBase = applyFilters(
          db('notes').where('notes.user_id', userId),
          filters,
          userId,
          { skipText: true },
        );
        if (viewed) {
          candidateBase
            .join('note_views', 'note_views.note_id', 'notes.id')
            .andWhere('note_views.user_id', userId);
        }
        scopeWorkspace(candidateBase, 'notes');
        const candidates = await candidateBase
          .clone()
          .select(COLUMNS)
          .orderBy('notes.updated_at', 'desc')
          .orderBy('notes.id', 'desc')
          .limit(FUZZY_CANDIDATE_LIMIT);
        const hydrated = await hydrate(candidates);
        const scored = hydrated
          .map((note) => {
            const corpus = [
              note.title ?? '',
              stripHtml(note.content),
              note.folder ?? '',
              ...(note.tags ?? []).map((tag) => tag.name),
            ].join(' ');
            const score = scoreFuzzyNote(tokens, tokenizeWords(corpus));
            return score === null ? null : { note, score };
          })
          .filter(Boolean);

        if (scored.length > 0) {
          scored.sort(
            (a, b) =>
              a.score - b.score ||
              new Date(b.note.updated_at ?? 0).getTime() -
                new Date(a.note.updated_at ?? 0).getTime() ||
              b.note.id - a.note.id,
          );
          const start = (page - 1) * limit;
          return {
            rows: scored.slice(start, start + limit).map((item) => item.note),
            total: scored.length,
            fuzzy: true,
          };
        }
      }
    }

    if (total === 0) return { rows: [], total: 0, fuzzy: false };

    const ordered = base.clone().select(COLUMNS);
    if (viewed) {
      ordered.orderBy('note_views.viewed_at', 'desc').orderBy('notes.id', 'desc');
    } else if (sort === 'custom') {
      ordered.orderBy('notes.sort_order', 'asc').orderBy('notes.id', 'asc');
    } else if (sort === 'size_desc' || sort === 'size_asc') {
      if (ACTIVE_VIEWS.has(view)) ordered.orderBy('notes.is_pinned', 'desc');
      const direction = sort === 'size_asc' ? 'ASC' : 'DESC';
      ordered
        .orderByRaw(`CHAR_LENGTH(notes.content) ${direction}`)
        .orderBy('notes.id', 'desc');
    } else {
      // Pinned notes float above the rest only in the working views (All Notes,
      // Recently Updated, Pinned). The selected sort still orders each group.
      if (ACTIVE_VIEWS.has(view)) ordered.orderBy('notes.is_pinned', 'desc');
      ordered.orderBy(column, direction).orderBy('notes.id', 'desc');
    }

    const rows = await ordered.limit(limit).offset((page - 1) * limit);
    return { rows: await hydrate(rows), total, fuzzy: false };
  },

  async reorderForUser(userId, ids) {
    await db.transaction(async (trx) => {
      for (let index = 0; index < ids.length; index += 1) {
        const query = trx('notes')
          .where({ id: ids[index], user_id: userId })
          .whereNull('deleted_at');
        scopeWorkspace(query, 'notes');
        await query.update({ sort_order: index, updated_at: trx.raw('updated_at') });
      }
    });
    return ids.length;
  },

  async recordView(userId, noteId) {
    await db.raw(
      'INSERT INTO note_views (user_id, note_id, viewed_at) VALUES (?, ?, CURRENT_TIMESTAMP) ' +
        'ON DUPLICATE KEY UPDATE viewed_at = CURRENT_TIMESTAMP',
      [userId, noteId],
    );
  },

  async countsForUser(userId) {
    const query = db('notes')
      .where({ user_id: userId });
    scopeWorkspace(query, 'notes');
    const row = await query
      .select(
        db.raw('SUM(deleted_at IS NULL AND archived_at IS NULL) AS active_count'),
        db.raw('SUM(deleted_at IS NULL AND archived_at IS NULL AND is_pinned = 1) AS pinned_count'),
        db.raw('SUM(deleted_at IS NULL AND archived_at IS NULL AND is_favorite = 1) AS favorite_count'),
        db.raw('SUM(deleted_at IS NULL AND archived_at IS NOT NULL) AS archive_count'),
        db.raw('SUM(deleted_at IS NOT NULL) AS trash_count'),
      )
      .first();

    const viewedQuery = db('note_views')
      .join('notes', 'notes.id', 'note_views.note_id')
      .where('note_views.user_id', userId)
      .where('notes.user_id', userId)
      .whereNull('notes.deleted_at')
      .whereNull('notes.archived_at');
    scopeWorkspace(viewedQuery, 'notes');
    const viewedRow = await viewedQuery.count({ total: 'note_views.note_id' }).first();

    const active = Number(row?.active_count ?? 0);
    return {
      all: active,
      recent: active,
      viewed: Number(viewedRow?.total ?? 0),
      pinned: Number(row?.pinned_count ?? 0),
      favorites: Number(row?.favorite_count ?? 0),
      archive: Number(row?.archive_count ?? 0),
      trash: Number(row?.trash_count ?? 0),
    };
  },

  // Used for import de-duplication: trashed notes should not block re-import.
  async allForUser(userId) {
    const query = db('notes')
      .select(COLUMNS)
      .where('notes.user_id', userId);
    scopeWorkspace(query, 'notes');
    const rows = await query
      .whereNull('notes.deleted_at')
      .orderBy('notes.created_at', 'asc');
    return hydrate(rows);
  },

  async updateForOwner(id, ownerId, patch) {
    const affected = await db('notes')
      .where({ id, user_id: ownerId })
      .whereNull('deleted_at')
      .update(patch);
    if (!affected) return null;
    return this.findById(id);
  },

  async updateForUser(id, userId, patch) {
    const query = db('notes')
      .where({ id, user_id: userId })
      .whereNull('deleted_at');
    scopeWorkspace(query, 'notes');
    const affected = await query.update(patch);
    if (!affected) return null;
    return this.findByIdForUser(id, userId);
  },

  async softDeleteForUser(id, userId, updatedAt = null) {
    const patch = { deleted_at: db.fn.now() };
    if (updatedAt) patch.updated_at = updatedAt;
    const query = db('notes').where({ id, user_id: userId }).whereNull('deleted_at');
    scopeWorkspace(query, 'notes');
    return query.update(patch);
  },

  async restoreForUser(id, userId, updatedAt = null) {
    const patch = { deleted_at: null };
    if (updatedAt) patch.updated_at = updatedAt;
    const query = db('notes').where({ id, user_id: userId }).whereNotNull('deleted_at');
    scopeWorkspace(query, 'notes');
    return query.update(patch);
  },

  // Permanent delete (row + cascade). Trash cleanup and explicit permanent
  // deletion use this; the normal DELETE endpoint only soft-deletes.
  async deleteForUser(id, userId) {
    const query = db('notes').where({ id, user_id: userId });
    scopeWorkspace(query, 'notes');
    return query.del();
  },
};

export default noteRepository;
