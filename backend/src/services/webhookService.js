import crypto from 'node:crypto';

import { db } from '../config/db.js';
import { AppError } from '../utils/AppError.js';
import { logger } from '../config/logger.js';

export const WEBHOOK_EVENTS = ['note.created', 'note.updated', 'note.deleted', 'task.created', 'task.updated', 'task.deleted'];
const MAX_ATTEMPTS = 4;
const REQUEST_TIMEOUT_MS = 5000;

function parseEvents(value) {
  if (Array.isArray(value)) return value;
  if (!value) return [];
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

function validateUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || '').trim());
  } catch {
    throw new AppError('Webhook URL is invalid', 400, 'WEBHOOK_URL_INVALID');
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new AppError('Webhook URL must use http or https', 400, 'WEBHOOK_URL_INVALID');
  }
  const host = url.hostname.toLowerCase();
  const blocked =
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
  if (blocked) throw new AppError('Webhook URL cannot target a private or local address', 400, 'WEBHOOK_URL_PRIVATE');
  return url.toString();
}

export function signPayload(secret, body, timestamp = Math.floor(Date.now() / 1000)) {
  const digest = crypto.createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
  return `t=${timestamp},v1=${digest}`;
}

function subscriptionDto(row, includeSecret = false) {
  return {
    id: row.id,
    url: row.url,
    description: row.description || '',
    events: parseEvents(row.events),
    active: Boolean(row.active),
    lastTriggeredAt: row.last_triggered_at,
    createdAt: row.created_at,
    ...(includeSecret ? { secret: row.secret } : {}),
  };
}

function deliveryDto(row) {
  return {
    id: row.id,
    subscriptionId: row.subscription_id,
    event: row.event,
    status: row.status,
    attempts: row.attempts,
    statusCode: row.last_status_code,
    error: row.last_error || null,
    deliveredAt: row.delivered_at,
    createdAt: row.created_at,
  };
}

function newSecret() {
  return `whsec_${crypto.randomBytes(24).toString('hex')}`;
}

export const webhookService = {
  WEBHOOK_EVENTS,

  async list(userId) {
    const rows = await db('webhook_subscriptions').where({ user_id: userId }).orderBy('created_at', 'desc');
    return { subscriptions: rows.map((row) => subscriptionDto(row)), events: WEBHOOK_EVENTS };
  },

  async create(userId, { url, events, description = '' }) {
    const cleanUrl = validateUrl(url);
    const cleanEvents = [...new Set(Array.isArray(events) ? events : [])];
    if (cleanEvents.length === 0) throw new AppError('Choose at least one webhook event', 400, 'WEBHOOK_EVENTS_REQUIRED');
    if (cleanEvents.some((event) => !WEBHOOK_EVENTS.includes(event))) {
      throw new AppError('Invalid webhook event', 400, 'WEBHOOK_EVENT_INVALID');
    }
    const existingCount = await db('webhook_subscriptions').where({ user_id: userId, active: true }).count({ count: '*' }).first();
    if (Number(existingCount.count) >= 20) throw new AppError('You can have up to 20 active webhooks', 400, 'WEBHOOK_LIMIT');
    const secret = newSecret();
    const [id] = await db('webhook_subscriptions').insert({
      user_id: userId,
      url: cleanUrl,
      description: String(description || '').trim().slice(0, 200) || null,
      secret,
      events: JSON.stringify(cleanEvents),
    });
    const row = await db('webhook_subscriptions').where({ id }).first();
    return { subscription: subscriptionDto(row, true) };
  },

  async remove(userId, rawId) {
    const id = Number(rawId);
    const row = await db('webhook_subscriptions').where({ id, user_id: userId }).first();
    if (!row) throw new AppError('Webhook subscription not found', 404, 'WEBHOOK_NOT_FOUND');
    await db('webhook_subscriptions').where({ id }).del();
    return { id, deleted: true };
  },

  async rotateSecret(userId, rawId) {
    const id = Number(rawId);
    const row = await db('webhook_subscriptions').where({ id, user_id: userId }).first();
    if (!row) throw new AppError('Webhook subscription not found', 404, 'WEBHOOK_NOT_FOUND');
    const secret = newSecret();
    await db('webhook_subscriptions').where({ id }).update({ secret });
    const fresh = await db('webhook_subscriptions').where({ id }).first();
    return { subscription: subscriptionDto(fresh, true) };
  },

  async listDeliveries(userId, rawId, limit = 50) {
    const id = Number(rawId);
    const sub = await db('webhook_subscriptions').where({ id, user_id: userId }).first();
    if (!sub) throw new AppError('Webhook subscription not found', 404, 'WEBHOOK_NOT_FOUND');
    const rows = await db('webhook_deliveries')
      .where({ subscription_id: id, user_id: userId })
      .orderBy('created_at', 'desc')
      .limit(Math.min(Math.max(Number(limit) || 50, 1), 100));
    return { deliveries: rows.map(deliveryDto) };
  },

  async dispatch(userId, event, payload) {
    if (!WEBHOOK_EVENTS.includes(event)) return { queued: 0 };
    const subs = await db('webhook_subscriptions').where({ user_id: userId, active: true });
    const matching = subs.filter((sub) => parseEvents(sub.events).includes(event));
    if (matching.length === 0) return { queued: 0 };
    const body = JSON.stringify({ event, createdAt: new Date().toISOString(), data: payload });
    const created = [];
    for (const sub of matching) {
      const [id] = await db('webhook_deliveries').insert({
        subscription_id: sub.id,
        user_id: userId,
        event,
        payload: body,
        status: 'pending',
      });
      created.push({ id, subscription: sub });
    }
    await Promise.allSettled(created.map((item) => this.attempt(item.id)));
    await db('webhook_subscriptions').whereIn('id', matching.map((sub) => sub.id)).update({ last_triggered_at: new Date() });
    return { queued: created.length };
  },

  async attempt(deliveryId) {
    const delivery = await db('webhook_deliveries').where({ id: deliveryId }).first();
    if (!delivery || delivery.status === 'success') return null;
    const sub = await db('webhook_subscriptions').where({ id: delivery.subscription_id }).first();
    if (!sub) return null;
    const attempts = Number(delivery.attempts) + 1;
    let statusCode = null;
    let errorMessage = null;
    let status = 'failed';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      const response = await fetch(sub.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': 'MemoSpace-Webhook/1.0',
          'X-MemoSpace-Event': delivery.event,
          'X-MemoSpace-Delivery': String(delivery.id),
          'X-MemoSpace-Signature': signPayload(sub.secret, delivery.payload),
        },
        body: delivery.payload,
        signal: controller.signal,
      });
      clearTimeout(timer);
      statusCode = response.status;
      if (response.ok) status = 'success';
      else errorMessage = `Receiver returned HTTP ${response.status}`;
    } catch (error) {
      errorMessage = error.name === 'AbortError' ? 'Request timed out' : error.message;
    }
    const now = new Date();
    await db('webhook_deliveries').where({ id: deliveryId }).update({
      status,
      attempts,
      last_status_code: statusCode,
      last_error: errorMessage,
      delivered_at: status === 'success' ? now : null,
      updated_at: now,
    });
    if (status !== 'success' && attempts < MAX_ATTEMPTS) {
      const delay = 500 * 2 ** (attempts - 1);
      const timer = setTimeout(() => {
        webhookService.attempt(deliveryId).catch((error) => logger.warn({ event: 'webhook.retry_failed', deliveryId, err: error }, 'webhook retry failed'));
      }, delay);
      if (typeof timer.unref === 'function') timer.unref();
    }
    return deliveryDto(await db('webhook_deliveries').where({ id: deliveryId }).first());
  },
};

export default webhookService;
