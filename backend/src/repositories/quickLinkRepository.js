import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const COLUMNS = [
  'id',
  'label',
  'url',
  'sort_order',
  'created_at',
  'updated_at',
];

function toDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    label: row.label,
    url: row.url,
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function listForUser(userId) {
  const query = db('quick_links').select(COLUMNS).where({ user_id: userId });
  scopeWorkspace(query, 'quick_links');
  const rows = await query.orderBy('sort_order', 'asc').orderBy('id', 'asc');
  return rows.map(toDto);
}

async function findByIdForUser(id, userId, database = db) {
  const query = database('quick_links').select(COLUMNS).where({ id, user_id: userId });
  scopeWorkspace(query, 'quick_links');
  const row = await query.first();
  return toDto(row);
}

async function create({ userId, label, url }) {
  const maxQuery = db('quick_links').where({ user_id: userId }).max({ max_order: 'sort_order' });
  scopeWorkspace(maxQuery, 'quick_links');
  const maxRow = await maxQuery.first();
  const [id] = await db('quick_links').insert({
    user_id: userId,
    workspace_id: currentWorkspaceId(),
    label,
    url,
    sort_order: Number(maxRow?.max_order ?? -1) + 1,
  });
  return findByIdForUser(id, userId);
}

async function update(id, userId, patch) {
  const data = {};
  if (patch.label !== undefined) data.label = patch.label;
  if (patch.url !== undefined) data.url = patch.url;
  if (patch.sortOrder !== undefined) data.sort_order = patch.sortOrder;
  const query = db('quick_links').where({ id, user_id: userId });
  scopeWorkspace(query, 'quick_links');
  const affected = await query.update(data);
  if (!affected) return null;
  return findByIdForUser(id, userId);
}

async function remove(id, userId) {
  const query = db('quick_links').where({ id, user_id: userId });
  scopeWorkspace(query, 'quick_links');
  return query.del();
}

export default { listForUser, findByIdForUser, create, update, remove };
