import { aiService } from '../services/aiService.js';
import writingAssistantService from '../services/writingAssistantService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const aiController = {
  status: asyncHandler(async (req, res) => {
    const data = await aiService.status(req.user.id);
    res.json({ success: true, data });
  }),

  usage: asyncHandler(async (req, res) => {
    const data = await aiService.usage(req.user.id, req.validatedQuery ?? req.query);
    res.json({ success: true, data });
  }),

  rebuildIndex: asyncHandler(async (req, res) => {
    const data = await aiService.rebuildIndex(req.user.id);
    res.json({ success: true, data });
  }),

  writing: asyncHandler(async (req, res) => {
    const data = await writingAssistantService.writing(req.user.id, req.body);
    res.json({ success: true, data });
  }),

  generateNoteDraft: asyncHandler(async (req, res) => {
    const data = await writingAssistantService.generateNoteDraft(req.user.id, req.body);
    res.json({ success: true, data });
  }),
};

export default aiController;
