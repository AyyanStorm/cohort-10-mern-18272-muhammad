import Joi from 'joi';

import { AppError } from '../utils/AppError.js';
import { isValidTimeZone } from '../utils/time.js';

export const EVENT_COLORS = ['orange', 'amber', 'green', 'blue', 'purple', 'red', 'gray'];
export const EVENT_RECURRENCE_RULES = ['none', 'daily', 'weekly', 'monthly'];

const timezoneSchema = Joi.string()
  .max(64)
  .custom((value, helpers) => {
    if (!isValidTimeZone(value)) return helpers.error('any.invalid');
    return value;
  })
  .messages({ 'any.invalid': 'timezone must be a valid IANA timezone' });

const nullableText = (max) =>
  Joi.string()
    .trim()
    .max(max)
    .allow('', null)
    .custom((value) => (value === '' ? null : value));

const eventFields = {
  title: Joi.string().trim().min(1).max(255),
  description: nullableText(5000),
  location: nullableText(255),
  start_at: Joi.date().iso(),
  end_at: Joi.date().iso(),
  all_day: Joi.boolean(),
  timezone: timezoneSchema,
  color: Joi.string().valid(...EVENT_COLORS),
  task_id: Joi.number().integer().min(1).allow(null),
  note_id: Joi.number().integer().min(1).allow(null),
  recurrence_rule: Joi.string().valid(...EVENT_RECURRENCE_RULES),
  recurrence_until: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).allow(null),
  reminder_minutes: Joi.number().integer().min(0).max(10080).allow(null),
};

export const createEventSchema = Joi.object({
  title: eventFields.title.required(),
  description: eventFields.description,
  location: eventFields.location,
  start_at: eventFields.start_at.required(),
  end_at: eventFields.end_at.required(),
  all_day: eventFields.all_day.default(false),
  timezone: eventFields.timezone.default('UTC'),
  color: eventFields.color.default('orange'),
  task_id: eventFields.task_id,
  note_id: eventFields.note_id,
  recurrence_rule: eventFields.recurrence_rule.default('none'),
  recurrence_until: eventFields.recurrence_until.default(null),
  reminder_minutes: eventFields.reminder_minutes.default(null),
}).options({ noDefaults: false });

export const updateEventSchema = Joi.object(eventFields)
  .min(1)
  .options({ noDefaults: true });

export const listEventsQuerySchema = Joi.object({
  from: Joi.date().iso(),
  to: Joi.date().iso(),
  limit: Joi.number().integer().min(1).max(500).default(200),
}).options({ noDefaults: false });

export const upcomingEventsQuerySchema = Joi.object({
  from: Joi.date().iso(),
  limit: Joi.number().integer().min(1).max(50).default(6),
}).options({ noDefaults: false });

export function validateEventIdParam(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return next(new AppError('Invalid event id', 400, 'INVALID_EVENT_ID'));
  }
  return next();
}
