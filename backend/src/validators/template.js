import Joi from 'joi';

export const templateKinds = ['note', 'board', 'project'];

export const templatePayloadSchema = Joi.object({
  name: Joi.string().trim().min(1).max(100).required(),
  kind: Joi.string().valid(...templateKinds).default('note'),
  description: Joi.string().allow('').max(255).default(''),
  data: Joi.object().default({}),
  title: Joi.string().allow('').max(255).default(''),
  content: Joi.string().allow('').max(100_000).default(''),
}).messages({
  'any.required': '{{#label}} is required',
  'string.empty': '{{#label}} cannot be empty',
  'string.max': '{{#label}} is too long',
});

export const noteLockSchema = Joi.object({
  password: Joi.string().min(4).max(100).required(),
}).messages({
  'any.required': 'password is required',
  'string.min': 'password must be at least 4 characters',
  'string.max': 'password must be at most 100 characters',
});
