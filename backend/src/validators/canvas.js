import Joi from 'joi';

const nodeSchema = Joi.object({
  id: Joi.alternatives().try(Joi.number().integer().min(1), Joi.string().trim().min(1).max(60)).required(),
  text: Joi.string().trim().max(255).allow('').default(''),
  x: Joi.number().min(0).max(10000).default(0),
  y: Joi.number().min(0).max(10000).default(0),
  color: Joi.string().valid('orange', 'amber', 'green', 'blue', 'purple', 'red', 'gray').allow(null),
  note_id: Joi.number().integer().min(1).allow(null),
});

const edgeSchema = Joi.object({
  id: Joi.alternatives().try(Joi.number().integer().min(1), Joi.string().trim().min(1).max(60)).required(),
  from: Joi.alternatives().try(Joi.number().integer().min(1), Joi.string().trim().min(1).max(60)).required(),
  to: Joi.alternatives().try(Joi.number().integer().min(1), Joi.string().trim().min(1).max(60)).required(),
  label: Joi.string().trim().max(120).allow('').default(''),
});

const dataSchema = Joi.object({
  nodes: Joi.array().items(nodeSchema).max(250).default([]),
  edges: Joi.array().items(edgeSchema).max(400).default([]),
});

export const createCanvasSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).required(),
  description: Joi.string().trim().max(255).allow('').default(''),
  data: dataSchema.default({ nodes: [], edges: [] }),
  template: Joi.string().valid('blank', 'mindmap').default('blank'),
  project_id: Joi.number().integer().min(1).allow(null),
  note_id: Joi.number().integer().min(1).allow(null),
});

export const updateCanvasSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120),
  description: Joi.string().trim().max(255).allow(''),
  data: dataSchema,
  project_id: Joi.number().integer().min(1).allow(null),
  note_id: Joi.number().integer().min(1).allow(null),
}).min(1);

export function validateCanvasIdParam(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ success: false, error: { message: 'Invalid canvas id', code: 'VALIDATION_ERROR' } });
  req.canvasId = id;
  return next();
}
