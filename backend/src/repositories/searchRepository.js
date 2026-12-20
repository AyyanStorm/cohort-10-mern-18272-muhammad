import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const SAVED_COLUMNS = [
  'id',
  'user_id',
  'name',
  'query',
  'filters',
  'created_at',
  'updated_at',
];
const HISTORY_COLUMNS = ['id', 'user_id', 'query', 'filters', 'searched_at'];
const MAX_HISTORY = 20;

export const MAX_SAVED_SEARCHES = 50;

function escapeLike(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function parseFilters(value) {
  if (!value) return {};
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function toSavedSearch(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    query: row.query ?? '',
    filters: parseFilters(row.filters),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toHistory(row) {
  if (!row) return null;
  return {
    id: row.id,
    query: row.query,
    filters: parseFilters(row.filters),
    searchedAt: row.searched_at,
  };
}

function serializeFilters(filters) {
  return JSON.stringify(filters ?? {});
}

export const searchRepository = {
  async listSaved(userId) {
    const query = db('saved_searches')
      .select(SAVED_COLUMNS)
      .where({ user_id: userId });
    scopeWorkspace(query, 'saved_searches');
    const rows = await query.orderBy('name', 'asc').orderBy('id', 'asc');
    return rows.map(toSavedSearch);
  },

  async countSaved(userId) {
    const query = db('saved_searches').where({ user_id: userId });
    scopeWorkspace(query, 'saved_searches');
    const [row] = await query.count({ total: 'id' });
    return Number(row?.total ?? 0);
  },

  async findSavedById(id, userId) {
    const query = db('saved_searches')
      .select(SAVED_COLUMNS)
      .where({ id, user_id: userId });
    scopeWorkspace(query, 'saved_searches');
    const row = await query.first();
    return toSavedSearch(row);
  },

  async findSavedByName(userId, name) {
    const query = db('saved_searches')
      .select(SAVED_COLUMNS)
      .where({ user_id: userId })
      .whereRaw('LOWER(name) = LOWER(?)', [name]);
    scopeWorkspace(query, 'saved_searches');
    const row = await query.first();
    return toSavedSearch(row);
  },

  async createSaved({ userId, name, query = '', filters = {} }) {
    const [id] = await db('saved_searches').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      query,
      filters: serializeFilters(filters),
    });
    return this.findSavedById(id, userId);
  },

  async updateSaved(id, userId, patch) {
    const payload = { ...patch, updated_at: db.fn.now() };
    if (patch.filters !== undefined) payload.filters = serializeFilters(patch.filters);
    const query = db('saved_searches').where({ id, user_id: userId });
    scopeWorkspace(query, 'saved_searches');
    const affected = await query.update(payload);
    if (!affected) return null;
    return this.findSavedById(id, userId);
  },

  async deleteSaved(id, userId) {
    const query = db('saved_searches').where({ id, user_id: userId });
    scopeWorkspace(query, 'saved_searches');
    return query.del();
  },

  async listHistory(userId, limit = MAX_HISTORY) {
    const query = db('search_history')
      .select(HISTORY_COLUMNS)
      .where({ user_id: userId });
    scopeWorkspace(query, 'search_history');
    const rows = await query
      .orderBy('searched_at', 'desc')
      .orderBy('id', 'desc')
      .limit(limit);
    return rows.map(toHistory);
  },

  async recordHistory({ userId, query, filters = {} }) {
    const existingQuery = db('search_history')
      .select('id')
      .where({ user_id: userId })
      .whereRaw('LOWER(query) = LOWER(?)', [query]);
    scopeWorkspace(existingQuery, 'search_history');
    const existing = await existingQuery.orderBy('searched_at', 'desc').first();

    let id;
    if (existing) {
      id = existing.id;
      const updateQuery = db('search_history').where({ id, user_id: userId });
      scopeWorkspace(updateQuery, 'search_history');
      await updateQuery.update({
        query,
        filters: serializeFilters(filters),
        searched_at: db.fn.now(),
      });
    } else {
      [id] = await db('search_history').insert({
        user_id: userId,
        workspace_id: currentWorkspaceId(),
        query,
        filters: serializeFilters(filters),
      });
    }

    // Keep only the newest MAX_HISTORY rows for this user + workspace.
    const rowsQuery = db('search_history')
      .select('id')
      .where({ user_id: userId });
    scopeWorkspace(rowsQuery, 'search_history');
    const rows = await rowsQuery.orderBy('searched_at', 'desc').orderBy('id', 'desc');
    if (rows.length > MAX_HISTORY) {
      const stale = rows.slice(MAX_HISTORY).map((row) => row.id);
      const deleteQuery = db('search_history').where({ user_id: userId });
      scopeWorkspace(deleteQuery, 'search_history');
      await deleteQuery.whereIn('id', stale).del();
    }

    const rowQuery = db('search_history')
      .select(HISTORY_COLUMNS)
      .where({ id, user_id: userId });
    scopeWorkspace(rowQuery, 'search_history');
    const row = await rowQuery.first();
    return toHistory(row);
  },

  async clearHistory(userId) {
    const query = db('search_history').where({ user_id: userId });
    scopeWorkspace(query, 'search_history');
    return query.del();
  },

  async suggestions(userId, { q = '', limit = 10 } = {}) {
    const term = String(q ?? '').trim();
    const like = `%${escapeLike(term)}%`;
    const suggestions = [];

    const historyQuery = db('search_history')
      .select(HISTORY_COLUMNS)
      .where({ user_id: userId });
    scopeWorkspace(historyQuery, 'search_history');
    const historyRows = await historyQuery
      .andWhere((builder) => {
        if (term) builder.whereRaw("query LIKE ? ESCAPE '\\\\'", [like]);
      })
      .orderBy('searched_at', 'desc')
      .limit(3);
    for (const item of historyRows) {
      suggestions.push({
        type: 'history',
        label: item.query,
        value: item.query,
        filters: parseFilters(item.filters),
        subtitle: 'Recent search',
      });
    }

    const savedQuery = db('saved_searches')
      .select(SAVED_COLUMNS)
      .where({ user_id: userId });
    scopeWorkspace(savedQuery, 'saved_searches');
    const savedRows = await savedQuery
      .andWhere((builder) => {
        if (term) {
          builder
            .whereRaw("name LIKE ? ESCAPE '\\\\'", [like])
            .orWhereRaw("query LIKE ? ESCAPE '\\\\'", [like]);
        }
      })
      .orderBy('name', 'asc')
      .limit(3);
    for (const item of savedRows) {
      suggestions.push({
        type: 'saved',
        label: item.name,
        value: item.query ?? '',
        filters: parseFilters(item.filters),
        savedId: item.id,
        subtitle: 'Saved search',
      });
    }

    if (term) {
      const tagQuery = db('tags')
        .select('id', 'name', 'color')
        .where({ user_id: userId });
      scopeWorkspace(tagQuery, 'tags');
      const tagRows = await tagQuery
        .whereRaw("name LIKE ? ESCAPE '\\\\'", [like])
        .orderBy('name', 'asc')
        .limit(3);
      for (const tag of tagRows) {
        suggestions.push({
          type: 'tag',
          label: tag.name,
          value: `tag:"${tag.name}"`,
          subtitle: 'Tag',
          color: tag.color ?? null,
        });
      }

      const folderQuery = db('folders')
        .select('id', 'name', 'color')
        .where({ user_id: userId });
      scopeWorkspace(folderQuery, 'folders');
      const folderRows = await folderQuery
        .whereRaw("name LIKE ? ESCAPE '\\\\'", [like])
        .orderBy('name', 'asc')
        .limit(3);
      for (const folder of folderRows) {
        suggestions.push({
          type: 'folder',
          label: folder.name,
          value: `folder:"${folder.name}"`,
          subtitle: 'Folder',
          color: folder.color ?? null,
        });
      }

      const noteQuery = db('notes')
        .select('id', 'title')
        .where({ user_id: userId })
        .whereNull('deleted_at')
        .whereNull('archived_at');
      scopeWorkspace(noteQuery, 'notes');
      const noteRows = await noteQuery
        .whereRaw("title LIKE ? ESCAPE '\\\\'", [like])
        .orderBy('updated_at', 'desc')
        .limit(5);
      for (const note of noteRows) {
        if (!note.title) continue;
        suggestions.push({
          type: 'note',
          label: note.title,
          value: note.title,
          subtitle: 'Note',
        });
      }
    }

    return suggestions.slice(0, limit);
  },
};

export default searchRepository;
