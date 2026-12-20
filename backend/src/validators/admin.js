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

export default { auditLogQuerySchema };
