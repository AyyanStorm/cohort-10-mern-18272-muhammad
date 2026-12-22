import Joi from 'joi';

export const createCommentSchema = Joi.object({
  body: Joi.string().trim().min(1).max(4000).required(),
  parentId: Joi.number().integer().positive().allow(null).default(null),
});

export const createSnapshotSchema = Joi.object({
  label: Joi.string().trim().max(120).allow('', null).default(''),
});
