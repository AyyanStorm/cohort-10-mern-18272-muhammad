import Joi from 'joi';

import { AppError } from '../utils/AppError.js';
import { TASK_PRIORITIES } from './task.js';

export const INBOX_TYPES = ['note', 'task', 'link', 'idea', 'file'];
export const INBOX_STATUSES = ['pending', 'organized', 'all'];
export const ORGANIZE_TARGETS = ['note', 'task'];

const title = Joi.string().trim().max(255).allow('', null);
const content = Joi.string().trim().max(10000).allow('', null);
const url = Joi.string().trim().max(2048).allow('', null).uri({ scheme: ['http', 'https'] });

const dateKey = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .custom((value, helpers) => {
    const [year, month, day] = value.split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return helpers.error('date.base');
    }
    return value;
  });

export const createInboxSchema = Joi.object({
  type: Joi.string().valid('note', 'task', 'link', 'idea').required(),
  title: title.default(''),
  content: content.default(''),
  url: url.default(null),
}).custom((value, helpers) => {
  const cleanTitle = typeof value.title === 'string' ? value.title.trim() : '';
  const cleanContent = typeof value.content === 'string' ? value.content.trim() : '';
  const cleanUrl = typeof value.url === 'string' ? value.url.trim() : '';
  if (value.type === 'link' && !cleanUrl) {
    return helpers.message('A link needs an http(s) URL');
  }
  if (value.type === 'task' && !cleanTitle) {
    return helpers.message('A task capture needs a title');
  }
  if (value.type === 'note' && !cleanTitle && !cleanContent) {
    return helpers.message('A note capture needs a title or some text');
  }
  if (value.type === 'idea' && !cleanContent && !cleanTitle) {
    return helpers.message('An idea needs some text');
  }
  return value;
});

export const updateInboxSchema = Joi.object({
  title,
  content,
  url,
})
  .min(1)
  .prefs({ noDefaults: true });

export const organizeInboxSchema = Joi.object({
  target: Joi.string().valid(...ORGANIZE_TARGETS).required(),
  folder: Joi.string().trim().max(80).allow('', null),
  priority: Joi.string().valid(...TASK_PRIORITIES).default('none'),
  due_date: dateKey.allow('', null).default(null),
});

export const listInboxQuerySchema = Joi.object({
  status: Joi.string().valid(...INBOX_STATUSES).default('pending'),
  type: Joi.string().valid(...INBOX_TYPES),
  search: Joi.string().trim().max(200).allow(''),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(50),
});

export function validateInboxIdParam(req, res, next) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return next(new AppError('Invalid inbox item id', 400, 'INVALID_INBOX_ID'));
  }
  req.inboxId = id;
  return next();
}

export default {
  createInboxSchema,
  updateInboxSchema,
  organizeInboxSchema,
  listInboxQuerySchema,
  INBOX_TYPES,
  INBOX_STATUSES,
  ORGANIZE_TARGETS,
};
