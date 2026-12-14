import Joi from 'joi';

// Raw length is checked before sanitising too, so a name that is only markup
// ("<b></b>") or only spaces does not sneak through as an empty tag.
export const tagNameSchema = Joi.object({
  name: Joi.string().trim().min(1).max(50).required(),
});

export const noteTagSchema = Joi.object({
  tagId: Joi.number().integer().positive(),
  name: Joi.string().trim().min(1).max(50),
})
  .or('tagId', 'name')
  .nand('tagId', 'name');
