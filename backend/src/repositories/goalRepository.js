import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const COLUMNS = [
  'id',
  'user_id',
  'goal_date',
  'title',
  'completed',
  'created_at',
  'updated_at',
];

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  const date = new Date(String(value).replace(' ', 'T') + (String(value).includes('T') ? '' : 'Z'));
  return Number.isNaN(date.getTime()) ? value : date.toISOString();
}

function toDateKey(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export function toDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    title: row.title,
    goalDate: toDateKey(row.goal_date),
    completed: Boolean(row.completed),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

async function listForUser(userId, date) {
  const query = db('daily_goals')
    .select(COLUMNS)
    .where({ user_id: userId, goal_date: date });
  scopeWorkspace(query, 'daily_goals');
  const rows = await query
    .orderBy('completed', 'asc')
    .orderBy('created_at', 'asc')
    .orderBy('id', 'asc');
  return rows.map(toDto);
}

async function countForDate(userId, date) {
  const query = db('daily_goals').where({ user_id: userId, goal_date: date });
  scopeWorkspace(query, 'daily_goals');
  const row = await query.count({ count: 'id' }).first();
  return Number(row?.count ?? 0);
}

async function findByIdForUser(id, userId, database = db) {
  const query = database('daily_goals').select(COLUMNS).where({ id, user_id: userId });
  scopeWorkspace(query, 'daily_goals');
  const row = await query.first();
  return toDto(row);
}

async function create({ userId, title, goalDate }, database = db) {
  const [id] = await database('daily_goals').insert({
    user_id: userId,
    workspace_id: currentWorkspaceId(),
    title,
    goal_date: goalDate,
    completed: false,
  });
  return findByIdForUser(id, userId, database);
}

async function update(id, userId, patch, database = db) {
  const query = database('daily_goals').where({ id, user_id: userId });
  scopeWorkspace(query, 'daily_goals');
  await query.update({ ...patch, updated_at: database.fn.now() });
  return findByIdForUser(id, userId, database);
}

async function remove(id, userId, database = db) {
  const query = database('daily_goals').where({ id, user_id: userId });
  scopeWorkspace(query, 'daily_goals');
  return query.del();
}

export const goalRepository = {
  listForUser,
  countForDate,
  findByIdForUser,
  create,
  update,
  remove,
};

export default goalRepository;
