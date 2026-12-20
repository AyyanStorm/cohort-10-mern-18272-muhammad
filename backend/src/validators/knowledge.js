import Joi from 'joi';

export const periodicNoteSchema = Joi.object({
  period: Joi.string().valid('daily', 'weekly', 'monthly').required(),
  date: Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const wikiNoteSchema = Joi.object({
  title: Joi.string().trim().max(255).allow('').default(''),
  content: Joi.string().allow('', null).max(200_000).default(''),
});

export const propertiesSchema = Joi.object({
  properties: Joi.array().items(Joi.object({
    key: Joi.string().trim().min(1).max(80).required(),
    value: Joi.alternatives().try(Joi.string().max(5000), Joi.number(), Joi.boolean()).allow(null),
    type: Joi.string().valid('text', 'number', 'date', 'checkbox', 'url').default('text'),
  })).max(50).required(),
});

export const collectionSchema = Joi.object({
  name: Joi.string().trim().min(1).max(100).required(),
  description: Joi.string().trim().max(255).allow('').default(''),
  filter: Joi.object({
    note_type: Joi.string().valid('note', 'wiki', 'daily', 'weekly', 'monthly', 'fleeting', 'literature', 'permanent').optional(),
    folder_id: Joi.number().integer().min(1).optional(),
    search: Joi.string().trim().max(120).optional(),
  }).default({}),
});

export const updateCollectionSchema = Joi.object({
  name: Joi.string().trim().min(1).max(100),
  description: Joi.string().trim().max(255).allow(''),
  filter: Joi.object({
    note_type: Joi.string().valid('note', 'wiki', 'daily', 'weekly', 'monthly', 'fleeting', 'literature', 'permanent').optional(),
    folder_id: Joi.number().integer().min(1).optional(),
    search: Joi.string().trim().max(120).optional(),
  }),
}).min(1);

export function validateNoteIdParam(req, res, next) {
  const id = Number(req.params.noteId);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ success: false, error: { message: 'Invalid note id', code: 'VALIDATION_ERROR' } });
  req.noteId = id;
  return next();
}

export function validateCollectionIdParam(req, res, next) {
  const id = Number(req.params.collectionId);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ success: false, error: { message: 'Invalid collection id', code: 'VALIDATION_ERROR' } });
  req.collectionId = id;
  return next();
}

export const entityLinkSchema = Joi.object({
  target_type: Joi.string().valid('project', 'task').required(),
  target_id: Joi.number().integer().min(1).required(),
});

export function validateLinkIdParam(req, res, next) {
  const id = Number(req.params.linkId);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ success: false, error: { message: 'Invalid link id', code: 'VALIDATION_ERROR' } });
  req.linkId = id;
  return next();
}
