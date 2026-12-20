import productivityService from '../services/productivityService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const productivityController = {
  overview: asyncHandler(async (req, res) => { res.json({ success: true, data: await productivityService.overview(req.user.id, req.query) }); }),
  stats: asyncHandler(async (req, res) => { res.json({ success: true, data: await productivityService.stats(req.user.id, req.query) }); }),
  listFocus: asyncHandler(async (req, res) => { res.json({ success: true, data: await productivityService.listFocus(req.user.id, req.query) }); }),
  createFocus: asyncHandler(async (req, res) => { res.status(201).json({ success: true, data: await productivityService.createFocus(req.user.id, req.body) }); }),
  removeFocus: asyncHandler(async (req, res) => { res.json({ success: true, data: await productivityService.removeFocus(req.user.id, req.resourceId) }); }),
  listHabits: asyncHandler(async (req, res) => { res.json({ success: true, data: await productivityService.listHabits(req.user.id, req.query) }); }),
  createHabit: asyncHandler(async (req, res) => { res.status(201).json({ success: true, data: await productivityService.createHabit(req.user.id, req.body) }); }),
  updateHabit: asyncHandler(async (req, res) => { res.json({ success: true, data: await productivityService.updateHabit(req.user.id, req.resourceId, req.body) }); }),
  removeHabit: asyncHandler(async (req, res) => { res.json({ success: true, data: await productivityService.removeHabit(req.user.id, req.resourceId) }); }),
  toggleHabit: asyncHandler(async (req, res) => { res.json({ success: true, data: await productivityService.toggleHabit(req.user.id, req.resourceId, req.body) }); }),
  journal: asyncHandler(async (req, res) => { res.json({ success: true, data: await productivityService.journal(req.user.id, req.query) }); }),
  saveJournal: asyncHandler(async (req, res) => { res.json({ success: true, data: await productivityService.saveJournal(req.user.id, req.body) }); }),
};
export default productivityController;
