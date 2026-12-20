import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const COLUMNS = [
  'id',
  'user_id',
  'type',
  'title',
  'content',
  'url',
  'file_path',
  'file_name',
  'file_mime',
  'file_size',
  'file_category',
  'status',
  'organized_target',
  'organized_id',
  'organized_at',
  'created_at',
  'updated_at',
];

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value).replace(' ', 'T') + (String(value).includes('T') ? '' : 'Z'));
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function escapeLike(value) {
  return String(value).replace(/[\\%_]/g, '\\$&');
}

export function toDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    type: row.type,
    title: row.title ?? '',
    content: row.content ?? '',
    url: row.url ?? '',
    fileName: row.file_name ?? null,
    fileMime: row.file_mime ?? null,
    fileSize: row.file_size ?? null,
    fileCategory: row.file_category ?? null,
    hasFile: Boolean(row.file_path),
    status: row.status,
    organizedTarget: row.organized_target ?? null,
    organizedId: row.organized_id ?? null,
    organizedAt: toIso(row.organized_at),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

async function listForUser(userId, { status = 'pending', type, search, page = 1, limit = 50 } = {}) {
  const base = db('inbox_items').where('inbox_items.user_id', userId);
  scopeWorkspace(base, 'inbox_items');
  if (status !== 'all') base.andWhere('inbox_items.status', status);
  if (type) base.andWhere('inbox_items.type', type);
  if (search && search.trim()) {
    const like = `%${escapeLike(search.trim())}%`;
    base.andWhere(function searchGroup() {
      this.where('inbox_items.title', 'like', like)
        .orWhere('inbox_items.content', 'like', like)
        .orWhere('inbox_items.url', 'like', like)
        .orWhere('inbox_items.file_name', 'like', like);
    });
  }

  const [{ total }] = await base.clone().count({ total: 'inbox_items.id' });
  const rows = await base
    .clone()
    .select(COLUMNS)
    .orderBy('inbox_items.created_at', 'desc')
    .orderBy('inbox_items.id', 'desc')
    .limit(limit)
    .offset((page - 1) * limit);

  return { items: rows.map(toDto), total: Number(total) };
}

async function countsForUser(userId) {
  const query = db('inbox_items')
    .select('status', 'type', db.raw('COUNT(*) AS count'))
    .where('user_id', userId);
  scopeWorkspace(query, 'inbox_items');
  const rows = await query.groupBy('status', 'type');
  const byType = { note: 0, task: 0, link: 0, idea: 0, file: 0 };
  let pending = 0;
  let organized = 0;
  let total = 0;
  for (const row of rows) {
    const count = Number(row.count ?? 0);
    total += count;
    if (row.status === 'pending') {
      pending += count;
      if (Object.prototype.hasOwnProperty.call(byType, row.type)) byType[row.type] += count;
    } else if (row.status === 'organized') {
      organized += count;
    }
  }
  return { pending, organized, total, byType };
}

async function findByIdForUser(id, userId, database = db) {
  const query = database('inbox_items').select(COLUMNS).where({ id, user_id: userId });
  scopeWorkspace(query, 'inbox_items');
  const row = await query.first();
  return row ?? null;
}

async function create(data, database = db) {
  const [id] = await database('inbox_items').insert({
    user_id: data.userId,
    workspace_id: currentWorkspaceId(),
    type: data.type,
    title: data.title ?? null,
    content: data.content ?? null,
    url: data.url ?? null,
    file_path: data.filePath ?? null,
    file_name: data.fileName ?? null,
    file_mime: data.fileMime ?? null,
    file_size: data.fileSize ?? null,
    file_category: data.fileCategory ?? null,
    status: 'pending',
  });
  return findByIdForUser(id, data.userId, database);
}

async function update(id, userId, patch, database = db) {
  const query = database('inbox_items').where({ id, user_id: userId });
  scopeWorkspace(query, 'inbox_items');
  await query.update({ ...patch, updated_at: database.fn.now() });
  return findByIdForUser(id, userId, database);
}

async function remove(id, userId, database = db) {
  const query = database('inbox_items').where({ id, user_id: userId });
  scopeWorkspace(query, 'inbox_items');
  return query.del();
}

export const inboxRepository = {
  listForUser,
  countsForUser,
  findByIdForUser,
  create,
  update,
  remove,
};

export default inboxRepository;
