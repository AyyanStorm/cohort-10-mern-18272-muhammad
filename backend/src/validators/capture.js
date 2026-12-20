import Joi from 'joi';

export const CAPTURE_TYPES = ['page', 'article', 'selection', 'image', 'screenshot', 'url', 'youtube', 'bookmark', 'highlight'];
export const CAPTURE_DESTINATIONS = ['note', 'inbox'];

export const createCaptureTokenSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80).default('Browser extension'),
});

export const captureSchema = Joi.object({
  type: Joi.string().valid(...CAPTURE_TYPES).default('page'),
  title: Joi.string().trim().max(250).allow('').default(''),
  url: Joi.string().trim().max(2048).allow('').default(''),
  content: Joi.string().allow('').max(500000).default(''),
  text: Joi.string().allow('').max(200000).default(''),
  excerpt: Joi.string().allow('').max(20000).default(''),
  selection: Joi.string().allow('').max(20000).default(''),
  metadata: Joi.object().unknown(true).default({}),
  highlights: Joi.array().items(Joi.string().trim().max(2000)).max(100).default([]),
  destination: Joi.string().valid(...CAPTURE_DESTINATIONS).default('inbox'),
  source: Joi.string().trim().max(30).default('extension'),
  image_data: Joi.string().max(12000000).allow('', null).default(null),
});

export const updateCaptureItemSchema = Joi.object({
  title: Joi.string().trim().max(250).allow(''),
  bookmarked: Joi.boolean(),
  highlights: Joi.array().items(Joi.string().trim().max(2000)).max(100),
}).min(1);

export const listCaptureItemsQuerySchema = Joi.object({
  q: Joi.string().trim().max(120).allow(''),
  type: Joi.string().valid(...CAPTURE_TYPES),
  bookmarked: Joi.string().valid('true', 'false'),
}).options({ noDefaults: true });

export function validateCaptureIdParam(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ success: false, error: { message: 'Invalid id', code: 'VALIDATION_ERROR' } });
  req.captureId = id;
  return next();
}
