import notificationService from '../services/notificationService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const notificationController = {
  list: asyncHandler(async (req, res) => {
    const data = await notificationService.listNotifications(req.user.id, req.validatedQuery);
    res.json({ success: true, data });
  }),

  unreadCount: asyncHandler(async (req, res) => {
    const data = await notificationService.getUnreadCount(req.user.id);
    res.json({ success: true, data });
  }),

  getPreferences: asyncHandler(async (req, res) => {
    const preferences = await notificationService.getPreferences(req.user.id);
    res.json({ success: true, data: { preferences } });
  }),

  updatePreferences: asyncHandler(async (req, res) => {
    const preferences = await notificationService.updatePreferences(req.user.id, req.body);
    res.json({ success: true, data: { preferences } });
  }),

  markRead: asyncHandler(async (req, res) => {
    const data = await notificationService.markRead(req.user.id, Number(req.params.id));
    res.json({ success: true, data });
  }),

  markAllRead: asyncHandler(async (req, res) => {
    const data = await notificationService.markAllRead(req.user.id);
    res.json({ success: true, data });
  }),

  snooze: asyncHandler(async (req, res) => {
    const data = await notificationService.snooze(req.user.id, Number(req.params.id), req.body);
    res.json({ success: true, data });
  }),
};

export default notificationController;
