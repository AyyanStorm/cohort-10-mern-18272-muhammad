import databaseViewService from '../services/databaseViewService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const databaseViewController = {
  list: asyncHandler(async (req, res) => { res.json({ success: true, data: await databaseViewService.list(req.user.id) }); }),
  create: asyncHandler(async (req, res) => { res.status(201).json({ success: true, data: await databaseViewService.create(req.user.id, req.body) }); }),
  update: asyncHandler(async (req, res) => { res.json({ success: true, data: await databaseViewService.update(req.user.id, req.resourceId, req.body) }); }),
  remove: asyncHandler(async (req, res) => { res.json({ success: true, data: await databaseViewService.remove(req.user.id, req.resourceId) }); }),
  rows: asyncHandler(async (req, res) => { res.json({ success: true, data: await databaseViewService.rows(req.user.id, req.resourceId) }); }),
};
export default databaseViewController;
