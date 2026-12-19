import { db } from '../config/db.js';
import { toUtcDate } from '../utils/time.js';

const NOTIFICATION_COLUMNS = [
  'id',
  'user_id',
  'reminder_id',
  'task_id',
  'note_id',
  'type',
  'title',
  'body',
  'metadata',
  'channels',
  'dedupe_key',
  'read_at',
  'snoozed_until',
  'created_at',
  'updated_at',
];

function parseJson(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function iso(value) {
  if (!value) return null;
  const parsed = toUtcDate(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function toNotificationDto(row, deliveries = []) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    reminderId: row.reminder_id,
    taskId: row.task_id,
    noteId: row.note_id,
    type: row.type,
    title: row.title,
    body: row.body ?? '',
    metadata: parseJson(row.metadata, {}),
    channels: parseJson(row.channels, []),
    read: Boolean(row.read_at),
    readAt: iso(row.read_at),
    snoozedUntil: iso(row.snoozed_until),
    createdAt: iso(row.created_at),
    deliveries: deliveries.map((delivery) => ({
      channel: delivery.channel,
      status: delivery.status,
      detail: delivery.detail ?? null,
    })),
  };
}

export function toDeliveryDto(row) {
  return {
    channel: row.channel,
    status: row.status,
    detail: row.detail ?? null,
  };
}

async function attachDeliveries(rows, database = db) {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const deliveries = await database('notification_deliveries')
    .whereIn('notification_id', ids)
    .select('notification_id', 'channel', 'status', 'detail');
  const byNotification = new Map();
  for (const delivery of deliveries) {
    const list = byNotification.get(delivery.notification_id) || [];
    list.push(delivery);
    byNotification.set(delivery.notification_id, list);
  }
  return rows.map((row) => toNotificationDto(row, byNotification.get(row.id) || []));
}

export async function createNotification(data, database = db) {
  const record = {
    user_id: data.userId,
    reminder_id: data.reminderId ?? null,
    task_id: data.taskId ?? null,
    note_id: data.noteId ?? null,
    type: data.type ?? 'reminder',
    title: data.title,
    body: data.body ?? null,
    metadata: data.metadata ? JSON.stringify(data.metadata) : null,
    channels: data.channels ? JSON.stringify(data.channels) : null,
    dedupe_key: data.dedupeKey ?? null,
  };
  const [id] = await database('notifications').insert(record);
  return Number(id);
}

export async function listNotificationsForUser(
  userId,
  { filter = 'all', limit = 50, page = 1 } = {},
  database = db,
) {
  const base = database('notifications').where({ user_id: userId });
  if (filter === 'unread') base.whereNull('read_at');
  if (filter === 'read') base.whereNotNull('read_at');

  const [{ total }] = await base.clone().count({ total: '*' });
  const rows = await base
    .clone()
    .select(NOTIFICATION_COLUMNS)
    .orderBy('created_at', 'desc')
    .orderBy('id', 'desc')
    .limit(limit)
    .offset((page - 1) * limit);

  return {
    notifications: await attachDeliveries(rows, database),
    total: Number(total),
  };
}

export async function countUnreadNotifications(userId, database = db) {
  const row = await database('notifications')
    .where({ user_id: userId })
    .whereNull('read_at')
    .count({ count: '*' })
    .first();
  return Number(row?.count ?? 0);
}

export async function findNotificationByIdForUser(id, userId, database = db) {
  const row = await database('notifications')
    .where({ id, user_id: userId })
    .select(NOTIFICATION_COLUMNS)
    .first();
  if (!row) return null;
  return (await attachDeliveries([row], database))[0];
}

export async function findNotificationWithUser(id, database = db) {
  const row = await database('notifications')
    .join('users', 'users.id', 'notifications.user_id')
    .where('notifications.id', id)
    .select('notifications.*', 'users.email as user_email', 'users.name as user_name')
    .first();
  if (!row) return null;
  return {
    notification: toNotificationDto(row),
    user: { id: row.user_id, email: row.user_email, name: row.user_name },
  };
}

export async function markNotificationRead(id, userId, database = db) {
  await database('notifications')
    .where({ id, user_id: userId })
    .whereNull('read_at')
    .update({ read_at: database.fn.now(), updated_at: database.fn.now() });
  return findNotificationByIdForUser(id, userId, database);
}

export async function markAllNotificationsRead(userId, database = db) {
  return database('notifications')
    .where({ user_id: userId })
    .whereNull('read_at')
    .update({ read_at: database.fn.now(), updated_at: database.fn.now() });
}

export async function snoozeNotificationRecord(id, userId, snoozedUntil, database = db) {
  await database('notifications')
    .where({ id, user_id: userId })
    .update({
      snoozed_until: snoozedUntil,
      read_at: database.raw('COALESCE(read_at, NOW())'),
      updated_at: database.fn.now(),
    });
  return findNotificationByIdForUser(id, userId, database);
}

export async function notificationExistsForDedupe(userId, dedupeKey, database = db) {
  if (!dedupeKey) return false;
  const row = await database('notifications')
    .where({ user_id: userId, dedupe_key: dedupeKey })
    .select('id')
    .first();
  return Boolean(row);
}

export async function recordDelivery(
  notificationId,
  channel,
  status,
  detail = null,
  database = db,
) {
  await database('notification_deliveries')
    .insert({
      notification_id: notificationId,
      channel,
      status,
      detail,
    })
    .onConflict(['notification_id', 'channel'])
    .merge({ status, detail, updated_at: database.fn.now() });
}

export const notificationRepository = {
  create: createNotification,
  listForUser: listNotificationsForUser,
  countUnread: countUnreadNotifications,
  findByIdForUser: findNotificationByIdForUser,
  findWithUser: findNotificationWithUser,
  markRead: markNotificationRead,
  markAllRead: markAllNotificationsRead,
  snooze: snoozeNotificationRecord,
  existsForDedupe: notificationExistsForDedupe,
  recordDelivery,
};

export default notificationRepository;
