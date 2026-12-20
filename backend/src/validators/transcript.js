import Joi from 'joi';

const segmentSchema = Joi.object({
  start: Joi.number().min(0).default(0),
  end: Joi.number().min(0).default(0),
  speaker: Joi.string().trim().max(80).allow('', null).default(null),
  text: Joi.string().trim().max(5000).allow('').default(''),
});

export const createTranscriptSchema = Joi.object({
  attachment_id: Joi.number().integer().min(1).allow(null),
  note_id: Joi.number().integer().min(1).allow(null),
  title: Joi.string().trim().max(160).allow('').default(''),
  language: Joi.string().trim().min(2).max(20).default('en'),
  content: Joi.string().trim().max(200000).allow('').default(''),
  segments: Joi.array().items(segmentSchema).max(5000).default([]),
  duration_seconds: Joi.number().integer().min(0).max(86400).allow(null),
}).or('attachment_id', 'note_id');

export const updateTranscriptSchema = Joi.object({
  title: Joi.string().trim().max(160).allow(''),
  language: Joi.string().trim().min(2).max(20),
  content: Joi.string().trim().max(200000).allow(''),
  segments: Joi.array().items(segmentSchema).max(5000),
  duration_seconds: Joi.number().integer().min(0).max(86400).allow(null),
}).min(1);

export const transcribeSchema = Joi.object({
  language: Joi.string().trim().min(2).max(20).allow('').default(''),
});

export function validateTranscriptIdParam(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ success: false, error: { message: 'Invalid transcript id', code: 'VALIDATION_ERROR' } });
  req.transcriptId = id;
  return next();
}

export function validateAttachmentIdParam(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ success: false, error: { message: 'Invalid attachment id', code: 'VALIDATION_ERROR' } });
  req.attachmentId = id;
  return next();
}
