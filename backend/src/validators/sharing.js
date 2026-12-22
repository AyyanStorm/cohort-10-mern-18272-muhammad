import Joi from 'joi';

export const SHARE_RESOURCE_TYPES = ['note', 'folder', 'workspace'];
export const SHARE_LINK_ROLES = ['viewer', 'editor'];
export const SHARE_COLLABORATOR_ROLES = ['viewer', 'editor', 'admin'];

export const createShareLinkSchema = Joi.object({
  resourceType: Joi.string().valid(...SHARE_RESOURCE_TYPES).required(),
  resourceId: Joi.number().integer().positive().required(),
  role: Joi.string().valid(...SHARE_LINK_ROLES).default('viewer'),
  password: Joi.string().min(4).max(100).allow('', null).optional(),
  expiresAt: Joi.date().iso().allow(null).optional(),
});

export const shareResourceQuerySchema = Joi.object({
  resourceType: Joi.string().valid(...SHARE_RESOURCE_TYPES).required(),
  resourceId: Joi.number().integer().positive().required(),
});

export const inviteCollaboratorSchema = Joi.object({
  resourceType: Joi.string().valid(...SHARE_RESOURCE_TYPES).required(),
  resourceId: Joi.number().integer().positive().required(),
  email: Joi.string().trim().lowercase().email().max(255).required(),
  role: Joi.string().valid(...SHARE_COLLABORATOR_ROLES).default('viewer'),
});

export const acceptShareInviteSchema = Joi.object({
  token: Joi.string().trim().min(16).max(256).required(),
});

export const unlockShareSchema = Joi.object({
  password: Joi.string().min(1).max(100).required(),
});

export default {
  SHARE_RESOURCE_TYPES,
  SHARE_LINK_ROLES,
  SHARE_COLLABORATOR_ROLES,
  createShareLinkSchema,
  shareResourceQuerySchema,
  inviteCollaboratorSchema,
  acceptShareInviteSchema,
  unlockShareSchema,
};
