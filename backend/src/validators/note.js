import Joi from 'joi';

const title = Joi.string().trim().min(1).max(255);
const content = Joi.string().allow('', null).max(200_000);

export const createNoteSchema = Joi.object({
  title: title.required(),
  content: content.default(''),
});

export const updateNoteSchema = Joi.object({
  title,
  content,
}).min(1);

export const listNotesQuerySchema = Joi.object({
  search: Joi.string().trim().max(200),
  sort: Joi.string().valid('newest', 'oldest', 'title', 'updated'),
  from: Joi.date().iso(),
  to: Joi.date().iso(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(20),
});

export const importPayloadSchema = Joi.array()
  .items(
    Joi.object({
      title: title.required(),
      content: content.default(''),
      // Files exported by this app carry id/created_at/updated_at; accept and ignore them.
    }).unknown(true),
  )
  .min(1)
  .max(500);
