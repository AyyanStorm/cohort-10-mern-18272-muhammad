import canvasService from '../services/canvasService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const canvasController = {
  list: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await canvasService.list(req.user.id) });
  }),
  get: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await canvasService.get(req.user.id, req.canvasId) });
  }),
  create: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await canvasService.create(req.user.id, req.body) });
  }),
  update: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await canvasService.update(req.user.id, req.canvasId, req.body) });
  }),
  remove: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await canvasService.remove(req.user.id, req.canvasId) });
  }),
};
export default canvasController;
