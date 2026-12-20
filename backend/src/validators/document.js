import Joi from 'joi';

const annotationTypes = ['highlight', 'comment', 'drawing', 'underline', 'sticky'];
const colorSchema = Joi.string().valid('orange', 'amber', 'green', 'blue', 'purple', 'red', 'gray');

export const annotationCreateSchema = Joi.object({
  page: Joi.number().integer().min(1).max(5000).default(1),
  type: Joi.string().valid(...annotationTypes).default('comment'),
  data: Joi.object().unknown(true).allow(null),
  color: colorSchema.allow(null),
  comment: Joi.string().trim().max(2000).allow('').default(''),
});

export const annotationUpdateSchema = Joi.object({
  page: Joi.number().integer().min(1).max(5000),
  type: Joi.string().valid(...annotationTypes),
  data: Joi.object().unknown(true).allow(null),
  color: colorSchema.allow(null),
  comment: Joi.string().trim().max(2000).allow(''),
}).min(1);

export const mergePdfsSchema = Joi.object({
  attachment_ids: Joi.array().items(Joi.number().integer().min(1)).min(2).max(20).unique().required(),
  note_id: Joi.number().integer().min(1).required(),
  name: Joi.string().trim().min(1).max(120).allow('').default(''),
});

export const splitPdfSchema = Joi.object({
  pages: Joi.array().items(Joi.number().integer().min(1).max(5000)).min(1).max(100).required(),
});

export const rotatePdfSchema = Joi.object({
  angle: Joi.number().integer().valid(90, 180, 270).required(),
  pages: Joi.array().items(Joi.number().integer().min(1).max(5000)).min(1).max(500).allow(null),
});

export const bulkDownloadSchema = Joi.object({
  attachment_ids: Joi.array().items(Joi.number().integer().min(1)).min(1).max(50).unique().required(),
});

export const extractTextSchema = Joi.object({
  ocr: Joi.boolean().default(false),
});

export function validateFileIdParam(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, error: { message: 'Invalid file id', code: 'VALIDATION_ERROR' } });
  }
  req.fileId = id;
  return next();
}

export function validateAnnotationParam(req, res, next) {
  const id = Number(req.params.annotationId);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, error: { message: 'Invalid annotation id', code: 'VALIDATION_ERROR' } });
  }
  req.annotationId = id;
  return next();
}

export function validateVersionParam(req, res, next) {
  const id = Number(req.params.versionId);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ success: false, error: { message: 'Invalid version id', code: 'VALIDATION_ERROR' } });
  }
  req.versionId = id;
  return next();
}
