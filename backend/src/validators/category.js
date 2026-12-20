import Joi from 'joi';

import {
  CUSTOMIZATION_COLORS,
  NOTEBOOK_COVERS,
  isValidFolderIcon,
} from '../utils/customization.js';

const parentId = Joi.number().integer().min(1).allow(null);
const color = Joi.string()
  .valid(...CUSTOMIZATION_COLORS)
  .allow(null);
const icon = Joi.string()
  .trim()
  .max(16)
  .allow(null)
  .custom((value, helpers) =>
    value === null || isValidFolderIcon(value) ? value : helpers.error('any.invalid'),
  );
const cover = Joi.string().valid(...NOTEBOOK_COVERS).allow(null);

export const categoryNameSchema = Joi.object({
  name: Joi.string().trim().max(100).required(),
  parentId: parentId.default(null),
  color: color.default(null),
  icon: icon.default(null),
  cover: cover.default(null),
  pinned: Joi.boolean().default(false),
  favorite: Joi.boolean().default(false),
});

export const categoryUpdateSchema = Joi.object({
  name: Joi.string().trim().max(100),
  parentId,
  color,
  icon,
  cover,
  pinned: Joi.boolean(),
  favorite: Joi.boolean(),
}).min(1);

export default { categoryNameSchema, categoryUpdateSchema };
