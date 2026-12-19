import { Router } from 'express';

import reminderController from '../controllers/reminderController.js';
import authMiddleware from '../middlewares/auth.js';
import validate from '../middlewares/validate.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import {
  createReminderSchema,
  listRemindersQuerySchema,
  updateReminderSchema,
  validateReminderIdParam,
} from '../validators/reminder.js';

const router = Router();

router.use(authMiddleware);

router.get('/', validate(listRemindersQuerySchema, 'query'), reminderController.list);
router.post(
  '/',
  writeLimiter,
  validate(createReminderSchema),
  reminderController.create,
);
router.get('/:id', validateReminderIdParam, reminderController.get);
router.patch(
  '/:id',
  writeLimiter,
  validateReminderIdParam,
  validate(updateReminderSchema),
  reminderController.update,
);
router.delete(
  '/:id',
  writeLimiter,
  validateReminderIdParam,
  reminderController.remove,
);

export default router;
