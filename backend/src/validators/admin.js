import Joi from 'joi';

const dateKey = Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/);
const pagination = {
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(25),
};

export const auditLogQuerySchema = Joi.object({
  actor: Joi.alternatives().try(Joi.number().integer().min(1), Joi.string().valid('user', 'moderator', 'admin', 'super_admin')),
  actorId: Joi.number().integer().min(1),
  action: Joi.string().trim().max(80),
  target: Joi.string().trim().max(64),
  targetType: Joi.string().trim().max(40),
  targetId: Joi.string().trim().max(64),
  from: dateKey,
  to: dateKey,
  ...pagination,
}).options({ noDefaults: true }).default({});

export const listUsersQuerySchema = Joi.object({
  search: Joi.string().trim().max(120).allow(''),
  role: Joi.string().valid('user', 'moderator', 'admin', 'super_admin'),
  status: Joi.string().valid('active', 'suspended', 'deleted'),
  sort: Joi.string().valid('created_at', 'name', 'email', 'role', 'status', 'last_login_at').default('created_at'),
  order: Joi.string().valid('asc', 'desc').default('desc'),
  ...pagination,
}).options({ noDefaults: true });

export const changeRoleSchema = Joi.object({
  role: Joi.string().valid('user', 'moderator', 'admin', 'super_admin').required(),
  password: Joi.string().max(200).allow('', null).default(''),
});

export const suspendUserSchema = Joi.object({
  reason: Joi.string().trim().min(2).max(500).required(),
  until: Joi.date().iso().allow(null),
});

export const limitsSchema = Joi.object({
  ai_daily_limit: Joi.number().integer().min(0).max(100000).allow(null),
  storage_limit_mb: Joi.number().integer().min(0).max(1048576).allow(null),
  password: Joi.string().min(1).max(200),
}).min(1).or('ai_daily_limit', 'storage_limit_mb');

export const flagsSchema = Joi.object({
  feature_flags: Joi.object().pattern(/^[a-zA-Z0-9_.-]{1,60}$/, Joi.alternatives().try(Joi.boolean(), Joi.number(), Joi.string().max(200), Joi.valid(null))).max(50).required(),
});

export const deleteUserSchema = Joi.object({
  password: Joi.string().max(200).allow('', null).default(''),
  reason: Joi.string().trim().max(500).allow(''),
});

export const idParam = (name = 'user') => (req, res, next) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: `Invalid ${name} id` } });
  }
  return next();
};

export default {
  auditLogQuerySchema,
  listUsersQuerySchema,
  changeRoleSchema,
  suspendUserSchema,
  limitsSchema,
  flagsSchema,
  deleteUserSchema,
  idParam,
};

export const settingsUpdateSchema = Joi.object({
  registration_open: Joi.boolean(),
  ai_global_enabled: Joi.boolean(),
  default_ai_daily_limit: Joi.number().integer().min(0).max(100000),
  maintenance_mode: Joi.boolean(),
  support_access_disabled: Joi.boolean(),
  password: Joi.string().max(200).allow('', null).default(''),
}).min(1);

export const announcementCreateSchema = Joi.object({
  message: Joi.string().trim().min(1).max(1000).required(),
  type: Joi.string().valid('info', 'warning', 'maintenance').default('info'),
  startsAt: Joi.date().iso().allow(null),
  endsAt: Joi.date().iso().allow(null),
  active: Joi.boolean().default(true),
});

export const announcementUpdateSchema = Joi.object({
  message: Joi.string().trim().min(1).max(1000),
  type: Joi.string().valid('info', 'warning', 'maintenance'),
  startsAt: Joi.date().iso().allow(null),
  endsAt: Joi.date().iso().allow(null),
  active: Joi.boolean(),
}).min(1);

export const jobsQuerySchema = Joi.object({
  status: Joi.string().valid('queued', 'running', 'done', 'failed').default('failed'),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(25),
}).options({ noDefaults: true });

export const supportAccessSchema = Joi.object({
  reason: Joi.string().trim().min(20).max(1000).required(),
  password: Joi.string().max(200).allow('', null).default(''),
});
