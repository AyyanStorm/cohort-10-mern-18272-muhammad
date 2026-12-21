import aiPrivacyService from '../services/aiPrivacyService.js';
import adminStatsService from '../services/adminStatsService.js';
import announcementService from '../services/announcementService.js';
import settingsService from '../services/settingsService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const adminOpsController = {
  stats: asyncHandler(async (req, res) => { res.json({ success: true, data: await adminStatsService.stats() }); }),
  jobs: asyncHandler(async (req, res) => { res.json({ success: true, data: await adminStatsService.listJobs(req.validatedQuery ?? req.query) }); }),
  retryJob: asyncHandler(async (req, res) => { res.json({ success: true, data: await adminStatsService.retryJob(req.user, Number(req.params.id), req) }); }),
  discardJob: asyncHandler(async (req, res) => { res.json({ success: true, data: await adminStatsService.discardJob(req.user, Number(req.params.id), req) }); }),
  listAnnouncements: asyncHandler(async (req, res) => { res.json({ success: true, data: await announcementService.listAdmin(req.validatedQuery ?? req.query) }); }),
  createAnnouncement: asyncHandler(async (req, res) => { res.status(201).json({ success: true, data: await announcementService.create(req.user, req.body, req) }); }),
  updateAnnouncement: asyncHandler(async (req, res) => { res.json({ success: true, data: await announcementService.update(req.user, Number(req.params.id), req.body, req) }); }),
  removeAnnouncement: asyncHandler(async (req, res) => { res.json({ success: true, data: await announcementService.remove(req.user, Number(req.params.id), req) }); }),
  activeAnnouncements: asyncHandler(async (req, res) => { res.json({ success: true, data: { announcements: await announcementService.active() } }); }),
  getSettings: asyncHandler(async (req, res) => { res.json({ success: true, data: { settings: await settingsService.getSettings() } }); }),
  updateSettings: asyncHandler(async (req, res) => { res.json({ success: true, data: { settings: await settingsService.updateSettings(req.user, req.body, req) } }); }),
  aiAudit: asyncHandler(async (req, res) => { res.json({ success: true, data: await aiPrivacyService.adminAudit({ days: req.query.days }) }); }),
};
export default adminOpsController;
