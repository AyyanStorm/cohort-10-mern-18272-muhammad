import Joi from 'joi';

import { AUTOMATION_TRIGGERS, TASK_PRIORITIES } from '../services/automationService.js';

const actionSchema = Joi.object({
  type: Joi.string().valid('add_tag', 'move_to_folder', 'set_favorite', 'create_task', 'create_note').required(),
  params: Joi.object().default({}),
}).unknown(false);

const conditionsSchema = Joi.object({
  titleContains: Joi.string().trim().max(200).allow(''),
  contentContains: Joi.string().trim().max(200).allow(''),
  folder: Joi.string().trim().max(100).allow(''),
  priority: Joi.string().valid(...TASK_PRIORITIES).allow(''),
  status: Joi.string().trim().max(20).allow(''),
}).unknown(false);

const triggerConfigSchema = Joi.object({
  intervalMinutes: Joi.number().integer().min(5).max(43200),
}).unknown(false);

export const createAutomationRuleSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).required(),
  triggerType: Joi.string().valid(...AUTOMATION_TRIGGERS).required(),
  triggerConfig: triggerConfigSchema.default({}),
  conditions: conditionsSchema.default({}),
  actions: Joi.array().items(actionSchema).min(1).max(5).required(),
  enabled: Joi.boolean().default(true),
});

export const updateAutomationRuleSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120),
  triggerType: Joi.string().valid(...AUTOMATION_TRIGGERS),
  triggerConfig: triggerConfigSchema,
  conditions: conditionsSchema,
  actions: Joi.array().items(actionSchema).min(1).max(5),
  enabled: Joi.boolean(),
}).min(1);

export const inboundEmailSchema = Joi.object({
  from: Joi.string().trim().max(320).allow('', null),
  subject: Joi.string().trim().max(250).allow('', null),
  text: Joi.string().allow('', null).max(100000),
  html: Joi.string().allow('', null).max(100000),
}).or('text', 'html');

export const inboundShareSchema = Joi.object({
  url: Joi.string().trim().uri({ scheme: ['http', 'https'] }).max(2048).required(),
  title: Joi.string().trim().max(250).allow('', null),
  text: Joi.string().allow('', null).max(10000),
});

export const createInboundTokenSchema = Joi.object({
  label: Joi.string().trim().max(100).allow('', null).default(''),
});
