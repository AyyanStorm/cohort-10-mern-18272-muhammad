import Joi from 'joi';

const parentId = Joi.number().integer().min(1).allow(null);

export const categoryNameSchema = Joi.object({
  name: Joi.string().trim().max(100).required(),
  parentId: parentId.default(null),
});

export const categoryUpdateSchema = Joi.object({
  name: Joi.string().trim().max(100),
  parentId,
}).min(1);

export default { categoryNameSchema, categoryUpdateSchema };
