import transferService from '../services/transferService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const transferController = {
  exportWorkspace: asyncHandler(async (req, res) => {
    const { buffer } = await transferService.exportWorkspace(req.user.id);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="memospace-backup-${stamp}.zip"`);
    res.send(buffer);
  }),
  previewImport: asyncHandler(async (req, res) => {
    const preview = await transferService.previewImport(req.user.id, req.file);
    res.json({ success: true, data: preview });
  }),
  applyImport: asyncHandler(async (req, res) => {
    const result = await transferService.applyImport(req.user.id, req.file);
    res.status(201).json({ success: true, data: result });
  }),
  listJobs: asyncHandler(async (req, res) => {
    res.json({ success: true, data: { jobs: await transferService.listJobs(req.user.id) } });
  }),
};
export default transferController;
