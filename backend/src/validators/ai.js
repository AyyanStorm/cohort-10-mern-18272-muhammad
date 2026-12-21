import Joi from 'joi';

const tagPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Shape we demand back from the model. Anything else is treated as invalid
// output and triggers exactly one retry before the note is marked failed.
export const aiSuggestionSchema = Joi.object({
  title: Joi.string().trim().max(50).required(),
  tags: Joi.array()
    .items(Joi.string().trim().lowercase().max(30).pattern(tagPattern).messages({
      'string.pattern.base': 'tags must be lowercase single words or hyphenated',
    }))
    .max(5)
    .required(),
  folder: Joi.string().trim().max(50).allow('').required(),
});

export const aiAcceptSchema = Joi.object({
  tags: Joi.array().items(Joi.string().trim().min(1).max(50)).max(5),
  folder: Joi.string().trim().max(100).allow(''),
}).min(0);

export const aiUsageQuerySchema = Joi.object({
  limit: Joi.number().integer().min(1).max(100).default(20),
});

export const aiSearchQuerySchema = Joi.object({
  q: Joi.string().trim().min(2).max(400).required(),
  limit: Joi.number().integer().min(1).max(20).default(8),
}).options({ noDefaults: true });

