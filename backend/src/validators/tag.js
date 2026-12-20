import Joi from 'joi';

import { CUSTOMIZATION_COLORS } from '../utils/customization.js';

const color = Joi.string()
  .valid(...CUSTOMIZATION_COLORS)
  .allow(null);
const parentId = Joi.number().integer().positive().allow(null);

// Raw length is checked before sanitising too, so a name that is only markup
// ("<b></b>") or only spaces does not sneak through as an empty tag.
export const tagNameSchema = Joi.object({
  name: Joi.string().trim().min(1).max(50).required(),
  color: color.default(null),
  parentId: parentId.default(null),
});

export const tagUpdateSchema = Joi.object({
  name: Joi.string().trim().min(1).max(50),
  color,
  parentId,
}).min(1);

export const noteTagSchema = Joi.object({
  tagId: Joi.number().integer().positive(),
  name: Joi.string().trim().min(1).max(50),
})
  .or('tagId', 'name')
  .nand('tagId', 'name');

export default { tagNameSchema, tagUpdateSchema, noteTagSchema };
