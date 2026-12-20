import { db } from '../config/db.js';

const WORKSPACE_COLUMNS = [
  'workspaces.id',
  'workspaces.user_id',
  'workspaces.name',
  'workspaces.type',
  'workspaces.is_default',
  'workspaces.created_at',
  'workspaces.updated_at',
  'workspace_members.role',
];

function toDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    ownerId: row.user_id,
    name: row.name,
    type: row.type,
    isDefault: Boolean(row.is_default),
    role: row.role ?? 'owner',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function membershipQuery(database = db) {
  return database('workspaces')
    .join('workspace_members', 'workspace_members.workspace_id', 'workspaces.id')
    .select(WORKSPACE_COLUMNS);
}

export const workspaceRepository = {
  async listForUser(userId, database = db) {
    const rows = await membershipQuery(database)
      .where('workspace_members.user_id', userId)
      .orderBy('workspaces.is_default', 'desc')
      .orderBy('workspaces.id', 'asc');
    return rows.map(toDto);
  },

  async findForUser(id, userId, database = db) {
    const row = await membershipQuery(database)
      .where('workspaces.id', id)
      .andWhere('workspace_members.user_id', userId)
      .first();
    return toDto(row);
  },

  async findDefaultForUser(userId, database = db) {
    const row = await membershipQuery(database)
      .where('workspace_members.user_id', userId)
      .andWhere('workspaces.is_default', true)
      .orderBy('workspaces.id', 'asc')
      .first();
    return toDto(row);
  },

  async create({ userId, name, type = 'personal', isDefault = false }, database = db) {
    return database.transaction(async (trx) => {
      const [id] = await trx('workspaces').insert({
        user_id: userId,
        name,
        type,
        is_default: Boolean(isDefault),
      });
      await trx('workspace_members').insert({
        workspace_id: id,
        user_id: userId,
        role: 'owner',
      });
      return this.findForUser(id, userId, trx);
    });
  },

  async update(id, patch, database = db) {
    const data = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.type !== undefined) data.type = patch.type;
    if (Object.keys(data).length === 0) return false;
    const affected = await database('workspaces').where({ id }).update(data);
    return affected === 1;
  },

  async remove(id, database = db) {
    return database('workspaces').where({ id }).del();
  },
};

export default workspaceRepository;
