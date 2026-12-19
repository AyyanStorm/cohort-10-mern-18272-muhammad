import { db } from '../config/db.js';
import env from '../config/env.js';
import { logger } from '../config/logger.js';
import { ensurePreferencesForUser } from '../repositories/notificationPreferenceRepository.js';
import {
  createNotification,
  findNotificationByIdForUser,
  notificationExistsForDedupe,
  recordDelivery,
} from '../repositories/notificationRepository.js';
import { isWithinQuietHours } from '../utils/time.js';
import { enqueue } from './jobQueue.js';

export const NOTIFICATION_EMAIL_JOB = 'notification.email';

const CHANNELS = ['in_app', 'browser', 'email'];

export function buildEffectiveChannels(requestedChannels, preferences) {
  const requested =
    Array.isArray(requestedChannels) && requestedChannels.length > 0
      ? requestedChannels
      : CHANNELS;
  const effective = [];
  if (requested.includes('in_app') && preferences.inAppEnabled) effective.push('in_app');
  if (requested.includes('browser') && preferences.browserEnabled) effective.push('browser');
  if (requested.includes('email') && preferences.emailEnabled) effective.push('email');
  return effective;
}

/**
 * Persist a notification and its per-channel delivery rows. Runs inside the
 * caller's transaction (reminder sweep / summary sweep) so the reminder state
 * change and the notification leave together or not at all.
 */
export async function dispatchNotification({
  userId,
  type = 'reminder',
  title,
  body = '',
  metadata = {},
  reminderId = null,
  taskId = null,
  noteId = null,
  channels = null,
  dedupeKey = null,
  now = new Date(),
  database = db,
  preferences = null,
}) {
  const prefs = preferences ?? (await ensurePreferencesForUser(userId, database));
  if (dedupeKey && (await notificationExistsForDedupe(userId, dedupeKey, database))) {
    return null;
  }

  const effective = buildEffectiveChannels(channels, prefs);
  if (effective.length === 0) return null;

  const quietHours =
    Boolean(prefs.quietHoursEnabled) &&
    isWithinQuietHours(now, prefs.quietHoursStart, prefs.quietHoursEnd, prefs.timezone);

  const deliveries = [];
  if (effective.includes('in_app')) {
    deliveries.push({ channel: 'in_app', status: 'delivered', detail: null });
  }
  if (effective.includes('browser')) {
    deliveries.push({
      channel: 'browser',
      status: quietHours ? 'quiet_hours' : 'dispatched',
      detail: quietHours ? 'Held during quiet hours; shown in notification center' : null,
    });
  }
  if (effective.includes('email')) {
    if (quietHours) {
      deliveries.push({
        channel: 'email',
        status: 'quiet_hours',
        detail: 'Held during quiet hours',
      });
    } else if (!env.notifications.emailEnabled) {
      deliveries.push({
        channel: 'email',
        status: 'blocked_unverified',
        detail: 'Email delivery activates once the sender domain is verified',
      });
    } else {
      deliveries.push({ channel: 'email', status: 'queued', detail: null });
    }
  }

  let notificationId;
  try {
    notificationId = await createNotification(
      {
        userId,
        reminderId,
        taskId,
        noteId,
        type,
        title: String(title ?? '').slice(0, 255),
        body: body ? String(body) : null,
        metadata: { ...metadata, taskId, reminderId, noteId },
        channels: effective,
        dedupeKey,
      },
      database,
    );
  } catch (error) {
    // A concurrent sweep inserted the same deduped notification first.
    if (error?.code === 'ER_DUP_ENTRY') return null;
    throw error;
  }

  for (const delivery of deliveries) {
    await recordDelivery(
      notificationId,
      delivery.channel,
      delivery.status,
      delivery.detail ?? null,
      database,
    );
  }

  if (
    effective.includes('email') &&
    !quietHours &&
    env.notifications.emailEnabled
  ) {
    try {
      await enqueue(NOTIFICATION_EMAIL_JOB, { notificationId }, { database, userId });
    } catch (error) {
      logger.error({ err: error, notificationId }, 'could not enqueue reminder email');
      await recordDelivery(notificationId, 'email', 'failed', 'Could not queue email', database);
    }
  }

  const notification = await findNotificationByIdForUser(notificationId, userId, database);
  return { notification, quietHours, effectiveChannels: effective };
}

export default { dispatchNotification, buildEffectiveChannels };
