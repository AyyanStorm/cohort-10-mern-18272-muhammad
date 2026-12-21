import Joi from 'joi';

export const REPORT_REASONS = ['spam', 'abuse', 'copyright', 'privacy', 'misinformation', 'other'];

export const reportPublicShareSchema = Joi.object({
  reason: Joi.string().valid(...REPORT_REASONS).required(),
  details: Joi.string().max(2000).allow('', null).default(''),
});

export const reportsQuerySchema = Joi.object({
  status: Joi.string().valid('open', 'dismissed', 'actioned'),
  reason: Joi.string().valid(...REPORT_REASONS),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(25),
}).options({ noDefaults: true });

export const resolveReportSchema = Joi.object({
  status: Joi.string().valid('dismissed', 'actioned').required(),
});

export const sharesQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(25),
}).options({ noDefaults: true });
