import Joi from 'joi';

export const WORKSPACE_TYPES = ['personal', 'professional'];

export const createWorkspaceSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80).required(),
  type: Joi.string()
    .valid(...WORKSPACE_TYPES)
    .default('personal'),
});

export const updateWorkspaceSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80),
  type: Joi.string().valid(...WORKSPACE_TYPES),
}).min(1);

export default { WORKSPACE_TYPES, createWorkspaceSchema, updateWorkspaceSchema };
