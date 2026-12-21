import supportAccessService from '../services/supportAccessService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const supportAccessController = {
  request: asyncHandler(async (req, res) => { res.status(201).json({ success: true, data: await supportAccessService.requestAccess(req.user, Number(req.params.id), req.body, req) }); }),
  revoke: asyncHandler(async (req, res) => { res.json({ success: true, data: await supportAccessService.revokeAccess(req.user, Number(req.params.grantId), req) }); }),
  notes: asyncHandler(async (req, res) => { res.json({ success: true, data: await supportAccessService.listNotes(req.user, Number(req.params.id), req) }); }),
  note: asyncHandler(async (req, res) => { res.json({ success: true, data: await supportAccessService.getNote(req.user, Number(req.params.id), Number(req.params.noteId), req) }); }),
};
export default supportAccessController;
