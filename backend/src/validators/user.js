import Joi from 'joi';

export const updateProfileSchema = Joi.object({
  aiSuggestionsEnabled: Joi.boolean(),
}).min(1);
