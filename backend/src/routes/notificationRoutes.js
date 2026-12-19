import { Router } from 'express';

import notificationController from '../controllers/notificationController.js';
import authMiddleware from '../middlewares/auth.js';
import validate from '../middlewares/validate.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import {
  listNotificationsQuerySchema,
  snoozeNotificationSchema,
  updateNotificationPreferencesSchema,
  validateNotificationIdParam,
} from '../validators/notification.js';

const router = Router();

router.use(authMiddleware);

router.get(
  '/',
  validate(listNotificationsQuerySchema, 'query'),
  notificationController.list,
);
router.get('/unread-count', notificationController.unreadCount);
router.get('/preferences', notificationController.getPreferences);
router.patch(
  '/preferences',
  writeLimiter,
  validate(updateNotificationPreferencesSchema),
  notificationController.updatePreferences,
);
router.post('/read-all', writeLimiter, notificationController.markAllRead);
router.post(
  '/:id/read',
  writeLimiter,
  validateNotificationIdParam,
  notificationController.markRead,
);
router.post(
  '/:id/snooze',
  writeLimiter,
  validateNotificationIdParam,
  validate(snoozeNotificationSchema),
  notificationController.snooze,
);

export default router;
