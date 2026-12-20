import workspaceService from '../services/workspaceService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const workspaceController = {
  list: asyncHandler(async (req, res) => {
    const data = await workspaceService.list(req.user.id);
    res.json({ success: true, data });
  }),

  create: asyncHandler(async (req, res) => {
    const workspace = await workspaceService.create(req.user.id, req.body);
    res.status(201).json({ success: true, data: { workspace } });
  }),

  update: asyncHandler(async (req, res) => {
    const workspace = await workspaceService.update(req.user.id, req.params.id, req.body);
    res.json({ success: true, data: { workspace } });
  }),

  remove: asyncHandler(async (req, res) => {
    await workspaceService.remove(req.user.id, req.params.id);
    res.status(204).end();
  }),
};

export default workspaceController;
