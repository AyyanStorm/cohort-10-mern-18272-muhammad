import Joi from 'joi';

export const WORKSPACE_TYPES = ['personal', 'professional', 'team'];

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

export const workspaceMemberRole = ['viewer', 'editor', 'admin'];

export const addWorkspaceMemberSchema = Joi.object({
  email: Joi.string().trim().email().max(255).required(),
  role: Joi.string().valid(...workspaceMemberRole).default('viewer'),
});

export const updateWorkspaceMemberSchema = Joi.object({
  role: Joi.string().valid(...workspaceMemberRole).required(),
});

export default { WORKSPACE_TYPES, createWorkspaceSchema, updateWorkspaceSchema };
