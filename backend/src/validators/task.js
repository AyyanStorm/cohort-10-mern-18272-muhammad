import Joi from 'joi';

import { AppError } from '../utils/AppError.js';

export const TASK_STATUSES = ['pending', 'in_progress', 'completed'];
export const TASK_PRIORITIES = ['none', 'low', 'medium', 'high', 'urgent'];
export const TASK_SORTS = [
  'due_asc',
  'due_desc',
  'priority_desc',
  'priority_asc',
  'title_asc',
  'created_desc',
  'created_asc',
  'updated_desc',
  'updated_asc',
];
export const TASK_VIEWS = ['active', 'today', 'week', 'archive', 'trash'];
export const TASK_RECURRENCE_RULES = ['none', 'daily', 'weekly', 'monthly'];

const title = Joi.string().trim().min(1).max(255);
const description = Joi.string().trim().allow('', null).max(5000);
// Calendar date only (YYYY-MM-DD). Validated explicitly so a date like
// 2026-02-31 is rejected instead of being normalised into March.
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
const priority = Joi.string().valid(...TASK_PRIORITIES);
const status = Joi.string().valid(...TASK_STATUSES);
const progress = Joi.number().integer().min(0).max(100);
const taskTagList = Joi.array()
  .items(Joi.string().trim().min(1).max(50))
  .max(20)
  .default([]);
const taskTagPatch = Joi.array().items(Joi.string().trim().min(1).max(50)).max(20);
const taskCategoryName = Joi.string().trim().max(80).allow('', null);
const recurrenceRule = Joi.string().valid(...TASK_RECURRENCE_RULES).allow(null);

const subtaskSchema = Joi.object({
  id: Joi.number().integer().min(1),
  title: Joi.string().trim().min(1).max(255).required(),
  is_completed: Joi.boolean().default(false),
  position: Joi.number().integer().min(0).default(0),
  parent_id: Joi.number().integer().min(1).allow(null),
});

export const createTaskSchema = Joi.object({
  title: title.required(),
  description: description.default(''),
  note_id: Joi.number().integer().min(1),
  project_id: Joi.number().integer().min(1).allow(null),
  board_column_id: Joi.number().integer().min(1).allow(null),
  create_note: Joi.boolean().default(false),
  category_id: Joi.number().integer().min(1).allow(null),
  task_category: taskCategoryName,
  task_tags: taskTagList,
  status: status.default('pending'),
  priority: priority.default('none'),
  progress: progress.default(0),
  start_date: date.default(null),
  due_date: date.default(null),
  recurrence_rule: recurrenceRule.default(null),
  recurrence_until: date.default(null),
  blocked_by_task_id: Joi.number().integer().min(1).allow(null),
  subtasks: Joi.array().items(subtaskSchema).max(100).default([]),
});

export const updateTaskSchema = Joi.object({
  title,
  description,
  note_id: Joi.number().integer().min(1).allow(null),
  project_id: Joi.number().integer().min(1).allow(null),
  board_column_id: Joi.number().integer().min(1).allow(null),
  category_id: Joi.number().integer().min(1).allow(null),
  task_category: taskCategoryName,
  task_tags: taskTagPatch,
  status,
  priority,
  progress,
  start_date: date,
  due_date: date,
  recurrence_rule: recurrenceRule,
  recurrence_until: date,
  blocked_by_task_id: Joi.number().integer().min(1).allow(null),
  subtasks: Joi.array().items(subtaskSchema).max(100),
})
  .min(1)
  .prefs({ noDefaults: true });

export const listTasksQuerySchema = Joi.object({
  search: Joi.string().trim().max(200),
  sort: Joi.string().valid(...TASK_SORTS).default('due_asc'),
  view: Joi.string().valid(...TASK_VIEWS).default('active'),
  status,
  priority,
  due: Joi.string().valid('overdue', 'today', 'upcoming', 'none'),
  category: Joi.number().integer().min(1),
  tag: Joi.number().integer().min(1),
  task_category: Joi.number().integer().min(1),
  task_tag: Joi.number().integer().min(1),
  project_id: Joi.number().integer().min(1),
  board_column_id: Joi.number().integer().min(1),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(500).default(200),
});

export const bulkTaskSchema = Joi.object({
  ids: Joi.array().items(Joi.number().integer().min(1)).min(1).max(100).unique().required(),
  action: Joi.string().valid('status', 'priority', 'archive', 'trash', 'restore').required(),
  value: Joi.string().allow(null, ''),
}).custom((value, helpers) => {
  if (value.action === 'status' && !TASK_STATUSES.includes(value.value)) {
    return helpers.message('A valid status is required for this action');
  }
  if (value.action === 'priority' && !TASK_PRIORITIES.includes(value.value)) {
    return helpers.message('A valid priority is required for this action');
  }
  return value;
});

export const taskCommentSchema = Joi.object({
  body: Joi.string().trim().min(1).max(2000).required(),
});

export function validateCommentIdParam(req, res, next) {
  const commentId = Number(req.params.commentId);
  if (!Number.isInteger(commentId) || commentId <= 0) {
    return next(new AppError('Invalid comment id', 400, 'INVALID_ID'));
  }
  req.commentId = commentId;
  return next();
}

export function validateTaskIdParam(req, res, next) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return next(new AppError('Invalid task id', 400, 'INVALID_ID'));
  }
  req.taskId = id;
  return next();
}

export default {
  createTaskSchema,
  updateTaskSchema,
  listTasksQuerySchema,
  bulkTaskSchema,
  TASK_STATUSES,
  TASK_PRIORITIES,
};
