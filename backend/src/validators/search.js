import Joi from 'joi';

// Filters saved with a search are a small, validated snapshot of the dashboard
// filter state; arbitrary keys are stripped rather than stored.
export const savedFiltersSchema = Joi.object({
  sort: Joi.string().valid('newest', 'oldest', 'title', 'title_desc', 'updated'),
  status: Joi.string().valid('all', 'pinned', 'favorites').allow(''),
  categoryId: Joi.number().integer().min(1).allow(null, ''),
  tagId: Joi.number().integer().min(1).allow(null, ''),
  tagIds: Joi.array().items(Joi.number().integer().min(1)).max(20),
  tagMatch: Joi.string().valid('any', 'all'),
  from: Joi.string().trim().max(40).allow(''),
  to: Joi.string().trim().max(40).allow(''),
  updatedFrom: Joi.string().trim().max(40).allow(''),
  updatedTo: Joi.string().trim().max(40).allow(''),
});

export const savedSearchCreateSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80).required(),
  query: Joi.string().trim().max(200).allow('').default(''),
  filters: savedFiltersSchema.default({}),
});

export const savedSearchUpdateSchema = Joi.object({
  name: Joi.string().trim().min(1).max(80),
  query: Joi.string().trim().max(200).allow(''),
  filters: savedFiltersSchema,
}).min(1);

export const searchHistoryCreateSchema = Joi.object({
  query: Joi.string().trim().min(1).max(200).required(),
  filters: savedFiltersSchema.default({}),
});

export const searchSuggestionsQuerySchema = Joi.object({
  q: Joi.string().trim().max(100).allow('').default(''),
  limit: Joi.number().integer().min(1).max(20).default(10),
});

export default {
  savedFiltersSchema,
  savedSearchCreateSchema,
  savedSearchUpdateSchema,
  searchHistoryCreateSchema,
  searchSuggestionsQuerySchema,
};
