import Joi from 'joi';

export const categoryNameSchema = Joi.object({
  name: Joi.string().trim().max(100).required(),
});

export default { categoryNameSchema };
