import Joi from 'joi';

import { AppError } from '../utils/AppError.js';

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

export const createGoalSchema = Joi.object({
  title: Joi.string().trim().min(1).max(255).required(),
  goalDate: dateKey.required(),
});

export const updateGoalSchema = Joi.object({
  title: Joi.string().trim().min(1).max(255),
  completed: Joi.boolean(),
})
  .min(1)
  .prefs({ noDefaults: true });

export const listGoalsQuerySchema = Joi.object({
  date: dateKey,
});

export function validateGoalIdParam(req, res, next) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return next(new AppError('Invalid goal id', 400, 'INVALID_GOAL_ID'));
  }
  req.goalId = id;
  return next();
}

export default { createGoalSchema, updateGoalSchema, listGoalsQuerySchema };
