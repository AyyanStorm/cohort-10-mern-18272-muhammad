import moderationService from '../services/moderationService.js';
import shareService from '../services/shareService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const moderationController = {
  listReports: asyncHandler(async (req, res) => { res.json({ success: true, data: await moderationService.listReports(req.validatedQuery ?? req.query) }); }),
  resolveReport: asyncHandler(async (req, res) => { res.json({ success: true, data: await moderationService.resolveReport(req.user, Number(req.params.id), req.body, req) }); }),
  listShares: asyncHandler(async (req, res) => { res.json({ success: true, data: await shareService.adminListShares(req.validatedQuery ?? req.query) }); }),
  revokeShare: asyncHandler(async (req, res) => { res.json({ success: true, data: await shareService.adminRevokeShare(req.user, Number(req.params.id), req) }); }),
  createShare: asyncHandler(async (req, res) => { res.status(201).json({ success: true, data: await shareService.createShare(req.user.id, Number(req.params.id)) }); }),
  listOwnShares: asyncHandler(async (req, res) => { res.json({ success: true, data: await shareService.listOwnShares(req.user.id, Number(req.params.id)) }); }),
  revokeOwnShare: asyncHandler(async (req, res) => { res.json({ success: true, data: await shareService.revokeOwnShare(req.user.id, Number(req.params.id), Number(req.params.shareId)) }); }),
  getPublicShare: asyncHandler(async (req, res) => { res.json({ success: true, data: await shareService.getPublicShare(req.params.token) }); }),
  reportPublicShare: asyncHandler(async (req, res) => { res.status(201).json({ success: true, data: await shareService.reportPublicShare(req.params.token, req.body, req.ip) }); }),
};
export default moderationController;
