import Joi from 'joi';

import { AppError } from '../utils/AppError.js';
import { TIME_PATTERN, isValidTimeZone } from '../utils/time.js';

const timezoneSchema = Joi.string()
  .max(64)
  .custom((value, helpers) => (isValidTimeZone(value) ? value : helpers.error('any.invalid')));

export const listNotificationsQuerySchema = Joi.object({
  filter: Joi.string().valid('all', 'unread', 'read').default('all'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(50),
});

export const updateNotificationPreferencesSchema = Joi.object({
  inAppEnabled: Joi.boolean(),
  browserEnabled: Joi.boolean(),
  emailEnabled: Joi.boolean(),
  pushEnabled: Joi.boolean(),
  quietHoursEnabled: Joi.boolean(),
  quietHoursStart: Joi.string().pattern(TIME_PATTERN),
  quietHoursEnd: Joi.string().pattern(TIME_PATTERN),
  timezone: timezoneSchema,
  taskDueRemindersEnabled: Joi.boolean(),
  dailySummaryEnabled: Joi.boolean(),
  weeklySummaryEnabled: Joi.boolean(),
  summaryTime: Joi.string().pattern(TIME_PATTERN),
}).min(1);

export const snoozeNotificationSchema = Joi.object({
  minutes: Joi.number().integer().min(1).max(10080),
  snoozedUntil: Joi.date().iso(),
}).or('minutes', 'snoozedUntil');

export function validateNotificationIdParam(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return next(new AppError('Invalid notification id', 400, 'INVALID_ID'));
  }
  return next();
}

export { timezoneSchema };
