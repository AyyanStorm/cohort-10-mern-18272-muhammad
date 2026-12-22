import sharingService from '../services/sharingService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function shareId(req) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return null;
  }
  return id;
}

export const sharingController = {
  createLink: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await sharingService.createLink(req.user.id, req.body) });
  }),
  listLinks: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await sharingService.listLinks(req.user.id, req.validatedQuery ?? req.query) });
  }),
  revokeLink: asyncHandler(async (req, res) => {
    const id = shareId(req);
    if (!id) return res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid share link id' } });
    return res.json({ success: true, data: await sharingService.revokeLink(req.user.id, id) });
  }),
  inviteCollaborator: asyncHandler(async (req, res) => {
    res.status(201).json({ success: true, data: await sharingService.inviteCollaborator(req.user.id, req.body) });
  }),
  listCollaborators: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await sharingService.listCollaborators(req.user.id, req.validatedQuery ?? req.query) });
  }),
  revokeCollaborator: asyncHandler(async (req, res) => {
    const id = shareId(req);
    if (!id) return res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid collaborator id' } });
    return res.json({ success: true, data: await sharingService.revokeCollaborator(req.user.id, id) });
  }),
  revokeInvite: asyncHandler(async (req, res) => {
    const id = shareId(req);
    if (!id) return res.status(400).json({ success: false, error: { code: 'INVALID_ID', message: 'Invalid invite id' } });
    return res.json({ success: true, data: await sharingService.revokeInvite(req.user.id, id) });
  }),
  acceptInvite: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await sharingService.acceptInvite(req.user.id, req.body.token) });
  }),
  listShared: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await sharingService.listSharedWithMe(req.user.id) });
  }),
  listActivity: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await sharingService.listActivity(req.user.id, req.validatedQuery ?? req.query) });
  }),
  exportShared: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await sharingService.exportShared(req.user.id, req.validatedQuery ?? req.query) });
  }),
  getPublicShare: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await sharingService.getPublicShare(req.params.token) });
  }),
  unlockPublicShare: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await sharingService.getPublicShare(req.params.token, { password: req.body.password }) });
  }),
};

export default sharingController;
