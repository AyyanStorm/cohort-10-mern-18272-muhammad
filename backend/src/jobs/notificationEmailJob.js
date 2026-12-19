import { registerHandler } from '../services/jobQueue.js';
import env from '../config/env.js';
import mailer from '../services/mailer.js';
import {
  findNotificationWithUser,
  recordDelivery,
} from '../repositories/notificationRepository.js';

export const NOTIFICATION_EMAIL_JOB = 'notification.email';

/**
 * Job handler for a queued reminder email. The dispatcher only enqueues when
 * EMAIL_NOTIFICATIONS_ENABLED is true, but the flag is re-checked here so a
 * notification queued before a flag rollback is recorded as blocked instead of
 * being sent. Milestone: sender-domain verification currently keeps the flag off.
 */
export async function handleNotificationEmailJob(payload = {}) {
  const notificationId = Number(payload?.notificationId);
  if (!Number.isInteger(notificationId) || notificationId <= 0) {
    return { status: 'ignored', reason: 'invalid notification id' };
  }

  const found = await findNotificationWithUser(notificationId);
  if (!found) return { status: 'ignored', reason: 'notification not found' };

  if (!env.notifications.emailEnabled) {
    await recordDelivery(
      notificationId,
      'email',
      'blocked_unverified',
      'Email delivery activates once the sender domain is verified',
    );
    return { status: 'blocked_unverified' };
  }

  const clientUrl = String(env.clientUrl || '').replace(/\/$/, '');
  const result = await mailer.sendReminderEmail({
    to: found.user.email,
    title: found.notification.title,
    body: found.notification.body,
    url: clientUrl ? `${clientUrl}/notifications` : '',
  });

  if (result.delivered) {
    await recordDelivery(notificationId, 'email', 'sent', null);
    return { status: 'sent' };
  }

  await recordDelivery(
    notificationId,
    'email',
    'failed',
    result.reason || 'Email delivery failed',
  );
  return { status: 'failed' };
}

export const notificationJobHandlers = {
  [NOTIFICATION_EMAIL_JOB]: handleNotificationEmailJob,
};

export function registerNotificationHandlers() {
  return registerHandler(NOTIFICATION_EMAIL_JOB, handleNotificationEmailJob);
}

export default { handleNotificationEmailJob, registerNotificationHandlers };
