import noteService from '../services/noteService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function parseId(raw) {
  return Number.parseInt(raw, 10);
}

export const noteController = {
  list: asyncHandler(async (req, res) => {
    const data = await noteService.list(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  get: asyncHandler(async (req, res) => {
    const note = await noteService.get(req.user.id, parseId(req.params.id));
    res.json({ success: true, data: { note } });
  }),

  create: asyncHandler(async (req, res) => {
    const note = await noteService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data: { note } });
  }),

  update: asyncHandler(async (req, res) => {
    const note = await noteService.update(req.user.id, parseId(req.params.id), req.body);
    res.json({ success: true, data: { note } });
  }),

  remove: asyncHandler(async (req, res) => {
    await noteService.remove(req.user.id, parseId(req.params.id));
    res.status(204).end();
  }),
};

export default noteController;
