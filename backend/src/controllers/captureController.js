import captureService from '../services/captureService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const captureController = {
  listTokens: asyncHandler(async (req, res) => { res.json({ success: true, data: await captureService.listTokens(req.user.id) }); }),
  createToken: asyncHandler(async (req, res) => { res.status(201).json({ success: true, data: await captureService.createToken(req.user.id, req.body) }); }),
  revokeToken: asyncHandler(async (req, res) => { res.json({ success: true, data: await captureService.revokeToken(req.user.id, req.captureId) }); }),
  capture: asyncHandler(async (req, res) => { res.status(201).json({ success: true, data: await captureService.capture(req.user.id, req.body) }); }),
  listItems: asyncHandler(async (req, res) => { res.json({ success: true, data: await captureService.listItems(req.user.id, req.validatedQuery ?? req.query) }); }),
  updateItem: asyncHandler(async (req, res) => { res.json({ success: true, data: await captureService.updateItem(req.user.id, req.captureId, req.body) }); }),
  removeItem: asyncHandler(async (req, res) => { res.json({ success: true, data: await captureService.removeItem(req.user.id, req.captureId) }); }),
};
export default captureController;
