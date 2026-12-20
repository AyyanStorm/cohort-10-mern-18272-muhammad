import quickLinkService from '../services/quickLinkService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function parseId(raw) {
  return Number.parseInt(raw, 10);
}

export const quickLinkController = {
  list: asyncHandler(async (req, res) => {
    const data = await quickLinkService.list(req.user.id);
    res.json({ success: true, data });
  }),

  create: asyncHandler(async (req, res) => {
    const data = await quickLinkService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data: { quickLink: data } });
  }),

  update: asyncHandler(async (req, res) => {
    const data = await quickLinkService.update(req.user.id, parseId(req.params.id), req.body);
    res.json({ success: true, data: { quickLink: data } });
  }),

  remove: asyncHandler(async (req, res) => {
    const data = await quickLinkService.remove(req.user.id, parseId(req.params.id));
    res.json({ success: true, data });
  }),
};

export default quickLinkController;
