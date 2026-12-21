import adminUserService from '../services/adminUserService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const adminUserController = {
  list: asyncHandler(async (req, res) => {
    res.json({ success: true, data: await adminUserService.listUsers(req.user, req.validatedQuery ?? req.query) });
  }),
  detail: asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    res.json({ success: true, data: await adminUserService.getUser(req.user, id) });
  }),
  changeRole: asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    res.json({ success: true, data: await adminUserService.changeRole(req.user, id, req.body, req) });
  }),
  suspend: asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    res.json({ success: true, data: await adminUserService.suspendUser(req.user, id, req.body, req) });
  }),
  unsuspend: asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    res.json({ success: true, data: await adminUserService.unsuspendUser(req.user, id, req) });
  }),
  forceLogout: asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    res.json({ success: true, data: await adminUserService.forceLogout(req.user, id, req) });
  }),
  forcePasswordReset: asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    res.json({ success: true, data: await adminUserService.forcePasswordReset(req.user, id, req) });
  }),
  setLimits: asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    res.json({ success: true, data: await adminUserService.setLimits(req.user, id, req.body, req) });
  }),
  setFlags: asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    res.json({ success: true, data: await adminUserService.setFeatureFlags(req.user, id, req.body, req) });
  }),
  remove: asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    res.json({ success: true, data: await adminUserService.deleteUser(req.user, id, req.body, req) });
  }),
  restore: asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    res.json({ success: true, data: await adminUserService.restoreUser(req.user, id, req) });
  }),
};

export default adminUserController;
