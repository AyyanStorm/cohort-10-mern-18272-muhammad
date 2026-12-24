import Joi from 'joi';

import { AppError } from '../utils/AppError.js';

export const PROPERTY_TYPES = [
  'text',
  'number',
  'date',
  'checkbox',
  'select',
  'multi_select',
  'url',
  'email',
  'status',
  'relation',
  'rollup',
  'formula',
];
export const VIEW_TYPES = ['table', 'board', 'calendar', 'gallery'];

const dateKey = Joi.string()
  .pattern(/^\d{4}-\d{2}-\d{2}$/)
  .custom((value, helpers) => {
    const [year, month, day] = value.split('-').map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return helpers.error('date.base');
    }
    return value;
  });

const config = Joi.object({
  options: Joi.array().items(Joi.string().trim().min(1).max(80)).max(50),
  databaseId: Joi.number().integer().min(1),
  relationPropertyId: Joi.number().integer().min(1),
  targetPropertyId: Joi.number().integer().min(1),
  aggregate: Joi.string().valid('sum', 'avg', 'min', 'max', 'count', 'percent'),
  expression: Joi.string().trim().max(500).allow(''),
  datePropertyId: Joi.number().integer().min(1),
  coverPropertyId: Joi.number().integer().min(1),
}).unknown(false);

const viewConfig = Joi.object({
  search: Joi.string().max(200).allow(''),
  sort: Joi.alternatives().try(Joi.number().integer().min(0), Joi.string().max(120)).allow('', null),
  direction: Joi.string().valid('asc', 'desc'),
  groupBy: Joi.alternatives().try(Joi.number().integer().min(0), Joi.string().max(120)).allow('', null),
  datePropertyId: Joi.number().integer().min(1).allow(null),
  filters: Joi.array()
    .items(
      Joi.object({
        propertyId: Joi.alternatives().try(Joi.number().integer().min(1), Joi.string().max(120)).required(),
        op: Joi.string()
          .valid('contains', 'equals', 'not_equals', 'gt', 'lt', 'gte', 'lte', 'empty', 'not_empty')
          .required(),
        value: Joi.any(),
      }),
    )
    .max(20),
}).unknown(false);

export const createDatabaseSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).required(),
  description: Joi.string().trim().allow('', null).max(2000).default(''),
  icon: Joi.string().trim().max(40).allow('', null).default(null),
  template: Joi.string().trim().max(40).allow('', null),
  defaultView: Joi.string().valid(...VIEW_TYPES).default('table'),
  viewConfig: viewConfig.default({}),
});

export const updateDatabaseSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120),
  description: Joi.string().trim().allow('', null).max(2000),
  icon: Joi.string().trim().max(40).allow('', null),
  defaultView: Joi.string().valid(...VIEW_TYPES),
  viewConfig,
}).min(1);

export const createPropertySchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).required(),
  type: Joi.string().valid(...PROPERTY_TYPES).required(),
  config: config.default({}),
  position: Joi.number().integer().min(0).max(10000),
});

export const updatePropertySchema = Joi.object({
  name: Joi.string().trim().min(1).max(120),
  type: Joi.string().valid(...PROPERTY_TYPES),
  config,
  position: Joi.number().integer().min(0).max(10000),
}).min(1);

export const rowsSchema = Joi.object({
  values: Joi.object().unknown(true).default({}),
});

export const queryRowsSchema = Joi.object({
  viewId: Joi.number().integer().min(1),
  search: Joi.string().max(200).allow(''),
  sort: Joi.string().max(120).allow(''),
  direction: Joi.string().valid('asc', 'desc').default('asc'),
  groupBy: Joi.string().max(120).allow(''),
  filters: Joi.string().max(8000).allow(''),
  datePropertyId: Joi.number().integer().min(1),
  limit: Joi.number().integer().min(1).max(500).default(200),
});

export const createViewSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120).required(),
  type: Joi.string().valid(...VIEW_TYPES).default('table'),
  config: viewConfig.default({}),
  position: Joi.number().integer().min(0).max(1000),
});

export const updateViewSchema = Joi.object({
  name: Joi.string().trim().min(1).max(120),
  type: Joi.string().valid(...VIEW_TYPES),
  config: viewConfig,
  position: Joi.number().integer().min(0).max(1000),
}).min(1);

function positiveParam(paramName, targetKey, code) {
  return (req, res, next) => {
    const id = Number.parseInt(req.params[paramName], 10);
    if (!Number.isInteger(id) || id <= 0) {
      return next(new AppError(`Invalid ${paramName}`, 400, code));
    }
    req[targetKey] = id;
    return next();
  };
}

export const validateDatabaseIdParam = positiveParam('id', 'databaseId', 'INVALID_DATABASE_ID');
export const validatePropertyIdParam = positiveParam('propertyId', 'propertyId', 'INVALID_PROPERTY_ID');
export const validateRowIdParam = positiveParam('rowId', 'rowId', 'INVALID_ROW_ID');
export const validateViewIdParam = positiveParam('viewId', 'viewId', 'INVALID_VIEW_ID');

export default {
  createDatabaseSchema,
  updateDatabaseSchema,
  createPropertySchema,
  updatePropertySchema,
  rowsSchema,
  queryRowsSchema,
  createViewSchema,
  updateViewSchema,
  dateKey,
};
