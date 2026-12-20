import transcriptService from '../services/transcriptService.js';
import transcriptionProvider from '../services/transcriptionProvider.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const transcriptController = {
  providers: asyncHandler(async (req, res) => {
    res.json({ success: true, data: { provider: transcriptionProvider.status() } });
  }),
  list: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await transcriptService.list(req.user.id, req.validatedQuery ?? req.query) });
  }),
  forAttachment: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await transcriptService.forAttachment(req.user.id, req.attachmentId) });
  }),
  create: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await transcriptService.create(req.user.id, req.body) });
  }),
  update: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await transcriptService.update(req.user.id, req.transcriptId, req.body) });
  }),
  remove: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await transcriptService.remove(req.user.id, req.transcriptId) });
  }),
  transcribe: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await transcriptService.transcribe(req.user.id, req.transcriptId, req.body) });
  }),
};
export default transcriptController;
