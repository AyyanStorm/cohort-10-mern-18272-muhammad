import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const MAX_DATABASES_PER_USER = 50;

function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function databaseDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    icon: row.icon ?? null,
    template: row.template ?? null,
    defaultView: row.default_view ?? 'table',
    viewConfig: parseJson(row.view_config, {}),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function propertyDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    databaseId: row.database_id,
    name: row.name,
    type: row.type,
    config: parseJson(row.config, {}),
    position: row.position,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function rowDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    databaseId: row.database_id,
    values: parseJson(row.values_json, {}),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function viewDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    databaseId: row.database_id,
    name: row.name,
    type: row.type,
    config: parseJson(row.config, {}),
    position: row.position,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

const databaseRepository = {
  MAX_DATABASES_PER_USER,

  async listForUser(userId) {
    const query = db('databases').where({ user_id: userId });
    scopeWorkspace(query, 'databases');
    const rows = await query.orderBy('updated_at', 'desc').orderBy('id', 'desc');
    if (!rows.length) return [];
    const ids = rows.map((row) => row.id);
    const [properties, rowCounts] = await Promise.all([
      db('database_properties').whereIn('database_id', ids).select('database_id'),
      db('database_rows').whereIn('database_id', ids).select('database_id'),
    ]);
    const propertyCount = properties.reduce((map, row) => {
      map[row.database_id] = (map[row.database_id] || 0) + 1;
      return map;
    }, {});
    const rowCount = rowCounts.reduce((map, row) => {
      map[row.database_id] = (map[row.database_id] || 0) + 1;
      return map;
    }, {});
    return rows.map((row) => ({
      ...databaseDto(row),
      propertyCount: propertyCount[row.id] || 0,
      rowCount: rowCount[row.id] || 0,
    }));
  },

  async countForUser(userId) {
    const query = db('databases').where({ user_id: userId });
    scopeWorkspace(query, 'databases');
    const row = await query.count({ count: 'id' }).first();
    return Number(row?.count ?? 0);
  },

  async findByIdForUser(id, userId, database = db) {
    const query = database('databases').where({ id, user_id: userId });
    if (database === db) scopeWorkspace(query, 'databases');
    return databaseDto(await query.first());
  },

  async create({ userId, name, description, icon, template, defaultView, viewConfig }) {
    const [id] = await db('databases').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      description,
      icon: icon ?? null,
      template: template ?? null,
      default_view: defaultView ?? 'table',
      view_config: JSON.stringify(viewConfig ?? {}),
    });
    return this.findByIdForUser(id, userId);
  },

  async update(id, userId, patch) {
    const changes = {};
    if (patch.name !== undefined) changes.name = patch.name;
    if (patch.description !== undefined) changes.description = patch.description;
    if (patch.icon !== undefined) changes.icon = patch.icon;
    if (patch.defaultView !== undefined) changes.default_view = patch.defaultView;
    if (patch.viewConfig !== undefined) changes.view_config = JSON.stringify(patch.viewConfig ?? {});
    changes.updated_at = db.fn.now();
    const query = db('databases').where({ id, user_id: userId });
    scopeWorkspace(query, 'databases');
    await query.update(changes);
    return this.findByIdForUser(id, userId);
  },

  async touch(id, userId, database = db) {
    const query = database('databases').where({ id, user_id: userId });
    await query.update({ updated_at: database.fn.now() });
  },

  async remove(id, userId) {
    const query = db('databases').where({ id, user_id: userId });
    scopeWorkspace(query, 'databases');
    return query.del();
  },

  async listProperties(databaseId, userId) {
    return (await db('database_properties')
      .where({ database_id: databaseId, user_id: userId })
      .orderBy('position', 'asc')
      .orderBy('id', 'asc')).map(propertyDto);
  },

  async findPropertyById(id, databaseId, userId) {
    return propertyDto(
      await db('database_properties')
        .where({ id, database_id: databaseId, user_id: userId })
        .first(),
    );
  },

  async findPropertyByName(databaseId, userId, name) {
    return propertyDto(
      await db('database_properties')
        .where({ database_id: databaseId, user_id: userId })
        .whereRaw('LOWER(name) = ?', [String(name).toLowerCase()])
        .first(),
    );
  },

  async createProperty({ databaseId, userId, name, type, config, position }) {
    const [id] = await db('database_properties').insert({
      database_id: databaseId,
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      type,
      config: JSON.stringify(config ?? {}),
      position,
    });
    return this.findPropertyById(id, databaseId, userId);
  },

  async updateProperty(id, databaseId, userId, patch) {
    const changes = {};
    if (patch.name !== undefined) changes.name = patch.name;
    if (patch.type !== undefined) changes.type = patch.type;
    if (patch.config !== undefined) changes.config = JSON.stringify(patch.config ?? {});
    if (patch.position !== undefined) changes.position = patch.position;
    changes.updated_at = db.fn.now();
    await db('database_properties')
      .where({ id, database_id: databaseId, user_id: userId })
      .update(changes);
    return this.findPropertyById(id, databaseId, userId);
  },

  async removeProperty(id, databaseId, userId) {
    return db('database_properties')
      .where({ id, database_id: databaseId, user_id: userId })
      .del();
  },

  async listRows(databaseId, userId, database = db) {
    return (await database('database_rows')
      .where({ database_id: databaseId, user_id: userId })
      .orderBy('created_at', 'asc')
      .orderBy('id', 'asc')).map(rowDto);
  },

  async findRowById(id, databaseId, userId, database = db) {
    return rowDto(
      await database('database_rows')
        .where({ id, database_id: databaseId, user_id: userId })
        .first(),
    );
  },

  async createRow({ databaseId, userId, values }, database = db) {
    const [id] = await database('database_rows').insert({
      database_id: databaseId,
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      values_json: JSON.stringify(values ?? {}),
    });
    return this.findRowById(id, databaseId, userId, database);
  },

  async updateRow(id, databaseId, userId, values, database = db) {
    await database('database_rows')
      .where({ id, database_id: databaseId, user_id: userId })
      .update({ values_json: JSON.stringify(values ?? {}), updated_at: database.fn.now() });
    return this.findRowById(id, databaseId, userId, database);
  },

  async removeRow(id, databaseId, userId, database = db) {
    return database('database_rows')
      .where({ id, database_id: databaseId, user_id: userId })
      .del();
  },

  async countRows(databaseId, userId) {
    const row = await db('database_rows')
      .where({ database_id: databaseId, user_id: userId })
      .count({ count: 'id' })
      .first();
    return Number(row?.count ?? 0);
  },

  async findOwnedRowsByIds(ids, userId, databaseId = null) {
    if (!ids.length) return [];
    const query = db('database_rows').where({ user_id: userId }).whereIn('id', ids);
    if (databaseId) query.andWhere('database_id', databaseId);
    return query.select('id', 'database_id');
  },

  async findRowsByIds(ids, userId) {
    if (!ids.length) return [];
    return (await db('database_rows')
      .where({ user_id: userId })
      .whereIn('id', ids)).map(rowDto);
  },

  async listViews(databaseId, userId) {
    return (await db('custom_database_views')
      .where({ database_id: databaseId, user_id: userId })
      .orderBy('position', 'asc')
      .orderBy('id', 'asc')).map(viewDto);
  },

  async findViewById(id, databaseId, userId) {
    return viewDto(
      await db('custom_database_views')
        .where({ id, database_id: databaseId, user_id: userId })
        .first(),
    );
  },

  async createView({ databaseId, userId, name, type, config, position }) {
    const [id] = await db('custom_database_views').insert({
      database_id: databaseId,
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      type,
      config: JSON.stringify(config ?? {}),
      position,
    });
    return this.findViewById(id, databaseId, userId);
  },

  async updateView(id, databaseId, userId, patch) {
    const changes = {};
    if (patch.name !== undefined) changes.name = patch.name;
    if (patch.type !== undefined) changes.type = patch.type;
    if (patch.config !== undefined) changes.config = JSON.stringify(patch.config ?? {});
    if (patch.position !== undefined) changes.position = patch.position;
    changes.updated_at = db.fn.now();
    await db('custom_database_views')
      .where({ id, database_id: databaseId, user_id: userId })
      .update(changes);
    return this.findViewById(id, databaseId, userId);
  },

  async removeView(id, databaseId, userId) {
    return db('custom_database_views')
      .where({ id, database_id: databaseId, user_id: userId })
      .del();
  },
};

export { databaseDto, propertyDto, rowDto, viewDto };
export default databaseRepository;
