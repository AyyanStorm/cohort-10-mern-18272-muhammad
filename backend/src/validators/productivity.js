import Joi from 'joi';

const dateSchema = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/);

export const overviewQuerySchema = Joi.object({
  date: dateSchema,
}).options({ noDefaults: true });

export const statsQuerySchema = Joi.object({
  date: dateSchema,
  days: Joi.number().integer().min(7).max(365).default(84),
}).options({ noDefaults: false });

export const focusListQuerySchema = Joi.object({
  from: Joi.date().iso(),
  to: Joi.date().iso(),
}).options({ noDefaults: true });

export const createFocusSchema = Joi.object({
  label: Joi.string().trim().max(120).allow('').default(''),
  duration_minutes: Joi.number().integer().min(1).max(240).required(),
  started_at: Joi.date().iso(),
  ended_at: Joi.date().iso().allow(null),
  task_id: Joi.number().integer().min(1).allow(null),
  note_id: Joi.number().integer().min(1).allow(null),
});

export const habitSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).required(),
  color: Joi.string().valid('orange', 'amber', 'green', 'blue', 'purple', 'red', 'gray').default('orange'),
});

export const updateHabitSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120),
  color: Joi.string().valid('orange', 'amber', 'green', 'blue', 'purple', 'red', 'gray'),
  archived: Joi.boolean(),
}).min(1);

export const toggleHabitSchema = Joi.object({
  date: dateSchema.required(),
});

export const journalQuerySchema = Joi.object({ date: dateSchema }).options({ noDefaults: true });

export const journalSchema = Joi.object({
  date: dateSchema.required(),
  mood: Joi.number().integer().min(1).max(5).allow(null),
  energy: Joi.number().integer().min(1).max(5).allow(null),
  gratitude: Joi.string().trim().max(2000).allow('').default(''),
  highlights: Joi.string().trim().max(2000).allow('').default(''),
  notes: Joi.string().trim().max(5000).allow('').default(''),
});

export function validateIdParam(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, error: { message: 'Invalid id', code: 'VALIDATION_ERROR' } });
  }
  req.resourceId = id;
  return next();
}
