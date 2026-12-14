import Joi from 'joi';

export const updateProfileSchema = Joi.object({
  name: Joi.string().trim().min(1).max(100),
  email: Joi.string().trim().lowercase().email().max(255),
  // Password change: currentPassword proves it is the account owner, newPassword
  // is the replacement. Both or neither — a lone currentPassword is a mistake.
  currentPassword: Joi.string().min(1).max(72),
  newPassword: Joi.string().min(8).max(72),
  aiSuggestionsEnabled: Joi.boolean(),
})
  .and('currentPassword', 'newPassword')
  .or('name', 'email', 'newPassword', 'aiSuggestionsEnabled')
  .messages({
    'object.and': 'currentPassword and newPassword must be sent together',
    'object.missing': 'Nothing to update',
  });
