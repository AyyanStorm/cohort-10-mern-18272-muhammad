import Joi from 'joi';

export const VIEW_TYPES = ['table', 'board', 'calendar', 'gallery'];

const filtersSchema = Joi.object({
  search: Joi.string().trim().max(120).allow('').default(''),
  note_type: Joi.string().valid('note', 'wiki', 'daily', 'weekly', 'monthly').allow('', null),
  tag_id: Joi.number().integer().min(1).allow(null),
  folder_id: Joi.number().integer().min(1).allow(null),
  sort: Joi.string().valid('updated', 'created', 'title').default('updated'),
}).default({});

export const createDatabaseViewSchema = Joi.object({
  name: Joi.string().trim().min(1).max(100).required(),
  view_type: Joi.string().valid(...VIEW_TYPES).default('table'),
  filters: filtersSchema,
}).required();

export const updateDatabaseViewSchema = Joi.object({
  name: Joi.string().trim().min(1).max(100),
  view_type: Joi.string().valid(...VIEW_TYPES),
  filters: filtersSchema,
}).min(1);

export function validateViewIdParam(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, error: { message: 'Invalid view id', code: 'VALIDATION_ERROR' } });
  }
  req.resourceId = id;
  return next();
}
