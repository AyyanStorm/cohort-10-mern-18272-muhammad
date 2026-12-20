import Joi from 'joi';

const linkUrl = Joi.string()
  .trim()
  .max(1000)
  .uri({ scheme: ['http', 'https'] });
const label = Joi.string().trim().min(1).max(80);

export const createQuickLinkSchema = Joi.object({
  label: label.required(),
  url: linkUrl.required(),
});

export const updateQuickLinkSchema = Joi.object({
  label,
  url: linkUrl,
  sortOrder: Joi.number().integer().min(0).max(10000),
}).min(1);

export function validateQuickLinkIdParam(req, res, next) {
  const id = Number.parseInt(req.params.id, 10);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({
      success: false,
      error: { code: 'INVALID_ID', message: 'Invalid quick link id' },
    });
  }
  return next();
}

export default { createQuickLinkSchema, updateQuickLinkSchema, validateQuickLinkIdParam };
