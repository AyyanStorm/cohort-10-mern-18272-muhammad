import Joi from 'joi';

import { AppError } from '../utils/AppError.js';
import { REPEAT_RULES, REMINDER_CHANNELS } from '../services/reminderService.js';
import { timezoneSchema } from './notification.js';

const datePattern = /^\d{4}-\d{2}-\d{2}$/;

const reminderChannelsSchema = Joi.array()
  .items(Joi.string().valid(...REMINDER_CHANNELS))
  .min(1)
  .unique();

export const listRemindersQuerySchema = Joi.object({
  status: Joi.string().valid('active', 'inactive', 'all').default('active'),
  taskId: Joi.number().integer().min(1),
});

export const createReminderSchema = Joi.object({
  title: Joi.string().trim().min(1).max(255).required(),
  message: Joi.string().max(2000).allow('', null),
  task_id: Joi.number().integer().min(1).allow(null),
  note_id: Joi.number().integer().min(1).allow(null),
  remind_at: Joi.date().iso().required(),
  timezone: timezoneSchema,
  repeat_rule: Joi.string().valid(...REPEAT_RULES).default('none'),
  repeat_until: Joi.string().pattern(datePattern).allow(null),
  channels: reminderChannelsSchema.default(['in_app']),
  is_active: Joi.boolean().default(true),
});

export const updateReminderSchema = Joi.object({
  title: Joi.string().trim().min(1).max(255),
  message: Joi.string().max(2000).allow('', null),
  task_id: Joi.number().integer().min(1).allow(null),
  note_id: Joi.number().integer().min(1).allow(null),
  remind_at: Joi.date().iso(),
  timezone: timezoneSchema,
  repeat_rule: Joi.string().valid(...REPEAT_RULES),
  repeat_until: Joi.string().pattern(datePattern).allow(null),
  channels: reminderChannelsSchema,
  is_active: Joi.boolean(),
}).min(1);

export function validateReminderIdParam(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return next(new AppError('Invalid reminder id', 400, 'INVALID_ID'));
  }
  return next();
}
