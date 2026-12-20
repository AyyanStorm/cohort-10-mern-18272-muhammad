import searchService from '../services/searchService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function parseId(raw) {
  return Number.parseInt(raw, 10);
}

export const searchController = {
  listSaved: asyncHandler(async (req, res) => {
    const data = await searchService.listSaved(req.user.id);
    res.json({ success: true, data });
  }),

  createSaved: asyncHandler(async (req, res) => {
    const data = await searchService.createSaved(req.user.id, req.body);
    res.status(201).json({ success: true, data });
  }),

  updateSaved: asyncHandler(async (req, res) => {
    const data = await searchService.updateSaved(req.user.id, parseId(req.params.id), req.body);
    res.json({ success: true, data });
  }),

  deleteSaved: asyncHandler(async (req, res) => {
    await searchService.deleteSaved(req.user.id, parseId(req.params.id));
    res.status(204).end();
  }),

  listHistory: asyncHandler(async (req, res) => {
    const data = await searchService.listHistory(req.user.id);
    res.json({ success: true, data });
  }),

  recordHistory: asyncHandler(async (req, res) => {
    const data = await searchService.recordHistory(req.user.id, req.body);
    res.status(201).json({ success: true, data });
  }),

  clearHistory: asyncHandler(async (req, res) => {
    await searchService.clearHistory(req.user.id);
    res.status(204).end();
  }),

  universal: asyncHandler(async (req, res) => {
    const data = await searchService.universal(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  documents: asyncHandler(async (req, res) => {
    const data = await searchService.documents(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),
  suggestions: asyncHandler(async (req, res) => {
    const data = await searchService.suggestions(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),
};

export default searchController;
