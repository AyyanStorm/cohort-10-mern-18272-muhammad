import Joi from 'joi';

import { NOTEBOOK_COVERS } from '../utils/customization.js';

const date = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .allow('', null)
  .custom((value, helpers) => {
    if (value === '' || value === null) return value;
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
const color = Joi.string().valid(...NOTEBOOK_COVERS).allow(null);
const name = Joi.string().trim().min(1).max(120);
const description = Joi.string().trim().allow('', null).max(2000);

export const createProjectSchema = Joi.object({
  name: name.required(),
  description: description.default(''),
  status: Joi.string().valid('active', 'paused', 'completed', 'archived').default('active'),
  color: color.default(null),
  deadline: date.default(null),
});

export const updateProjectSchema = Joi.object({
  name,
  description,
  status: Joi.string().valid('active', 'paused', 'completed', 'archived'),
  color,
  deadline: date,
  position: Joi.number().integer().min(0).max(10000),
}).min(1);

export const createColumnSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80).required(),
  color: color.default(null),
  isDone: Joi.boolean().default(false),
  position: Joi.number().integer().min(0).max(1000),
});

export const updateColumnSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80),
  color,
  isDone: Joi.boolean(),
  position: Joi.number().integer().min(0).max(1000),
}).min(1);

export const moveTaskSchema = Joi.object({
  columnId: Joi.number().integer().min(1).required(),
});

export function validateProjectIdParam(req, res, next) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid project id' } });
  }
  req.projectId = id;
  return next();
}

export function validateColumnIdParam(req, res, next) {
  const id = Number.parseInt(req.params.columnId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid column id' } });
  }
  req.columnId = id;
  return next();
}

export function validateTaskIdParam(req, res, next) {
  const id = Number.parseInt(req.params.taskId, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid task id' } });
  }
  req.taskId = id;
  return next();
}

export default {
  createProjectSchema,
  updateProjectSchema,
  createColumnSchema,
  updateColumnSchema,
  moveTaskSchema,
  validateProjectIdParam,
  validateColumnIdParam,
  validateTaskIdParam,
};

export const createProjectViewSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80).required(),
  type: Joi.string().valid('list', 'table', 'timeline', 'calendar', 'gantt').required(),
  config: Joi.object({
    status: Joi.string().valid('pending', 'in_progress', 'completed').allow(''),
    priority: Joi.string().valid('low', 'medium', 'high').allow(''),
    sort: Joi.string().valid('due_date', 'priority', 'title', 'created_at'),
    groupBy: Joi.string().valid('status', 'priority', 'column'),
  }).default({}),
  isDefault: Joi.boolean().default(false),
});

export const updateProjectViewSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80),
  type: Joi.string().valid('list', 'table', 'timeline', 'calendar', 'gantt'),
  config: Joi.object({
    status: Joi.string().valid('pending', 'in_progress', 'completed').allow(''),
    priority: Joi.string().valid('low', 'medium', 'high').allow(''),
    sort: Joi.string().valid('due_date', 'priority', 'title', 'created_at'),
    groupBy: Joi.string().valid('status', 'priority', 'column'),
  }),
  isDefault: Joi.boolean(),
  position: Joi.number().integer().min(0),
}).min(1);

export function validateViewIdParam(req, res, next) {
  const viewId = Number(req.params.viewId);
  if (!Number.isInteger(viewId) || viewId < 1) {
    return res.status(400).json({ success: false, error: { message: 'Invalid view id', code: 'VALIDATION_ERROR' } });
  }
  req.viewId = viewId;
  return next();
}
