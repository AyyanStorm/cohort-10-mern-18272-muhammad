import Joi from 'joi';

import { NOTEBOOK_COVERS } from '../utils/customization.js';

// A note may be saved before it has a title: people paste content first, and the
// AI title suggestion only exists after the first save. At least one of
// title/content must be non-empty so we never store a completely blank note.
const title = Joi.string().trim().max(255).allow('');
const content = Joi.string().allow('', null).max(200_000);
const noteColor = Joi.string().valid(...NOTEBOOK_COVERS).allow(null);

function requireSomething(value, helpers) {
  const hasTitle = (value.title ?? '').trim() !== '';
  const hasContent = (value.content ?? '').trim() !== '';
  if (!hasTitle && !hasContent) {
    return helpers.message('A note needs a title or some content');
  }
  return value;
}

export const createNoteSchema = Joi.object({
  title: title.default(''),
  content: content.default(''),
  folder: Joi.string().trim().max(100).allow('').default(''),
  category: Joi.string().trim().max(100).allow(''),
  color: noteColor.default(null),
  pinned: Joi.boolean().default(false),
  favorite: Joi.boolean().default(false),
}).custom(requireSomething);

export const updateNoteSchema = Joi.object({
  title,
  content,
  folder: Joi.string().trim().max(100).allow(''),
  category: Joi.string().trim().max(100).allow(''),
  color: noteColor,
  pinned: Joi.boolean(),
  favorite: Joi.boolean(),
  archived: Joi.boolean(),
  expectedUpdatedAt: Joi.date().iso(),
}).min(1);

export const listNotesQuerySchema = Joi.object({
  search: Joi.string().trim().max(200),
  sort: Joi.string().valid(
    'newest',
    'oldest',
    'title',
    'title_desc',
    'updated',
    'size_desc',
    'size_asc',
    'custom',
  ),
  view: Joi.string()
    .valid('all', 'pinned', 'favorites', 'recent', 'viewed', 'archive', 'trash')
    .default('all'),
  from: Joi.date().iso(),
  to: Joi.date().iso(),
  updatedFrom: Joi.string()
    .trim()
    .max(40)
    .custom((value, helpers) =>
      Number.isNaN(new Date(value).getTime()) ? helpers.error('any.invalid') : value,
    ),
  updatedTo: Joi.string()
    .trim()
    .max(40)
    .custom((value, helpers) =>
      Number.isNaN(new Date(value).getTime()) ? helpers.error('any.invalid') : value,
    ),
  tag: Joi.number().integer().min(1),
  tagIds: Joi.string()
    .pattern(/^\d+(,\d+)*$/)
    .max(200),
  tagMatch: Joi.string().valid('any', 'all').default('any'),
  category: Joi.number().integer().min(1),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(20),
});

export const bulkNoteSchema = Joi.object({
  ids: Joi.array().items(Joi.number().integer().min(1)).min(1).max(100).unique().required(),
  action: Joi.string().valid('move', 'archive', 'unarchive', 'trash', 'restore').required(),
  folderId: Joi.number().integer().min(1).allow(null),
}).custom((value, helpers) => {
  if (value.action === 'move' && value.folderId === undefined) {
    return helpers.message('A folderId is required to move notes');
  }
  return value;
});

export const reorderNotesSchema = Joi.object({
  ids: Joi.array().items(Joi.number().integer().min(1)).min(1).max(500).unique().required(),
});

export const importPayloadSchema = Joi.array()
  .items(
    Joi.object({
      title: title.default(''),
      content: content.default(''),
      // Files exported by this app carry id/created_at/updated_at; accept and ignore them.
    }).unknown(true),
  )
  .min(1);
  // No upper .max(): the 2 MB upload limit is the real bound, and imports are
  // processed in batches of 500 rather than one insert per note.
