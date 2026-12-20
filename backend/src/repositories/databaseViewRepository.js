import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const COLUMNS = ['id', 'user_id', 'workspace_id', 'name', 'view_type', 'filters_json', 'created_at', 'updated_at'];
const MAX_VIEWS = 50;

function parseFilters(value) {
  if (!value) return {};
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function toDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    viewType: row.view_type,
    filters: parseFilters(row.filters_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const databaseViewRepository = {
  async listForUser(userId) {
    const query = db('database_views').select(COLUMNS).where({ user_id: userId });
    scopeWorkspace(query, 'database_views');
    const rows = await query.orderBy('updated_at', 'desc').orderBy('id', 'desc');
    return rows.map(toDto);
  },

  async countForUser(userId) {
    const query = db('database_views').where({ user_id: userId });
    scopeWorkspace(query, 'database_views');
    const row = await query.count({ count: 'id' }).first();
    return Number(row?.count ?? 0);
  },

  async findByIdForUser(id, userId) {
    const query = db('database_views').select(COLUMNS).where({ id, user_id: userId });
    scopeWorkspace(query, 'database_views');
    return toDto(await query.first());
  },

  async findByName(userId, name) {
    const query = db('database_views').select(COLUMNS).where({ user_id: userId, name });
    scopeWorkspace(query, 'database_views');
    return toDto(await query.first());
  },

  async create({ userId, name, viewType, filters }) {
    const [id] = await db('database_views').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      view_type: viewType,
      filters_json: JSON.stringify(filters ?? {}),
    });
    return this.findByIdForUser(id, userId);
  },

  async update(id, userId, patch) {
    const changes = {};
    if (patch.name !== undefined) changes.name = patch.name;
    if (patch.viewType !== undefined) changes.view_type = patch.viewType;
    if (patch.filters !== undefined) changes.filters_json = JSON.stringify(patch.filters ?? {});
    changes.updated_at = db.fn.now();
    const query = db('database_views').where({ id, user_id: userId });
    scopeWorkspace(query, 'database_views');
    await query.update(changes);
    return this.findByIdForUser(id, userId);
  },

  async remove(id, userId) {
    const query = db('database_views').where({ id, user_id: userId });
    scopeWorkspace(query, 'database_views');
    return query.del();
  },

  async rowsForUser(userId, filters = {}) {
    const query = db('notes')
      .leftJoin('folders', 'folders.id', 'notes.folder_id')
      .select('notes.id', 'notes.title', 'notes.note_type', 'notes.folder_id', 'folders.name as folder_name', 'notes.updated_at', 'notes.created_at')
      .where('notes.user_id', userId)
      .whereNull('notes.deleted_at');
    scopeWorkspace(query, 'notes');
    if (filters.note_type) query.andWhere('notes.note_type', filters.note_type);
    if (filters.folder_id) query.andWhere('notes.folder_id', Number(filters.folder_id));
    if (filters.search) query.andWhere('notes.title', 'like', `%${String(filters.search).replace(/[%_]/g, '\\$&')}%`);
    if (filters.tag_id) {
      query.whereExists(function tagFilter() {
        this.select(db.raw('1')).from('note_tags')
          .whereRaw('note_tags.note_id = notes.id')
          .andWhere('note_tags.tag_id', Number(filters.tag_id));
      });
    }
    const sort = filters.sort || 'updated';
    if (sort === 'title') query.orderBy('notes.title', 'asc');
    else if (sort === 'created') query.orderBy('notes.created_at', 'desc');
    else query.orderBy('notes.updated_at', 'desc');
    const rows = await query.limit(100);
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      noteType: row.note_type ?? 'note',
      folderId: row.folder_id ?? null,
      folderName: row.folder_name ?? null,
      updatedAt: row.updated_at,
      createdAt: row.created_at,
    }));
  },
};

export { MAX_VIEWS };
export default databaseViewRepository;
