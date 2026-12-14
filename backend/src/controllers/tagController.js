import tagService from '../services/tagService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { AppError } from '../utils/AppError.js';

function parseId(raw, label) {
  const id = Number.parseInt(raw, 10);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(`Invalid ${label} id`, 400, 'INVALID_ID');
  }
  return id;
}

export const tagController = {
  list: asyncHandler(async (req, res) => {
    const data = await tagService.list(req.user.id);
    res.json({ success: true, data });
  }),

  create: asyncHandler(async (req, res) => {
    const data = await tagService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data });
  }),

  rename: asyncHandler(async (req, res) => {
    const tagId = parseId(req.params.id, 'tag');
    const data = await tagService.rename(req.user.id, tagId, req.body);
    res.json({ success: true, data });
  }),

  remove: asyncHandler(async (req, res) => {
    const tagId = parseId(req.params.id, 'tag');
    const data = await tagService.remove(req.user.id, tagId);
    res.json({ success: true, data });
  }),

  attachToNote: asyncHandler(async (req, res) => {
    const noteId = parseId(req.params.id, 'note');
    const data = await tagService.attachToNote(req.user.id, noteId, req.body);
    res.status(201).json({ success: true, data });
  }),

  detachFromNote: asyncHandler(async (req, res) => {
    const noteId = parseId(req.params.id, 'note');
    const tagId = parseId(req.params.tagId, 'tag');
    const data = await tagService.detachFromNote(req.user.id, noteId, tagId);
    res.json({ success: true, data });
  }),
};

export default tagController;
