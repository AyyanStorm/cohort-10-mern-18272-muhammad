import Joi from 'joi';

import { API_KEY_SCOPES } from '../services/apiKeyService.js';
import { WEBHOOK_EVENTS } from '../services/webhookService.js';

export const createApiKeySchema = Joi.object({
  name: Joi.string().trim().min(1).max(100).required(),
  scopes: Joi.array().items(Joi.string().valid(...API_KEY_SCOPES)).min(1).unique().required(),
  expiresAt: Joi.date().iso().greater('now').allow(null).default(null),
});

export const createWebhookSchema = Joi.object({
  url: Joi.string().trim().uri({ scheme: ['http', 'https'] }).max(2048).required(),
  events: Joi.array().items(Joi.string().valid(...WEBHOOK_EVENTS)).min(1).unique().required(),
  description: Joi.string().trim().max(200).allow('', null).default(''),
});
