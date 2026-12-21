import { Router } from 'express';

import adminAuditController from '../controllers/adminAuditController.js';
import { adminOpsController } from '../controllers/adminOpsController.js';
import moderationController from '../controllers/moderationController.js';
import supportAccessController from '../controllers/supportAccessController.js';
import adminUserController from '../controllers/adminUserController.js';
import authMiddleware from '../middlewares/auth.js';
import { requireAuth, requirePermission } from '../middlewares/rbac.js';
import { adminRateLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import { announcementCreateSchema, announcementUpdateSchema, auditLogQuerySchema, changeRoleSchema, deleteUserSchema, flagsSchema, idParam, jobsQuerySchema, limitsSchema, listUsersQuerySchema, settingsUpdateSchema, supportAccessSchema, suspendUserSchema } from '../validators/admin.js';
import { reportsQuerySchema, resolveReportSchema, sharesQuerySchema } from '../validators/moderation.js';

const router = Router();
router.use(authMiddleware, requireAuth, adminRateLimiter);

router.get('/audit-logs', requirePermission('auditlog:read_own'), validate(auditLogQuerySchema, 'query'), adminAuditController.list);
router.get('/audit-logs/export', requirePermission('auditlog:export'), validate(auditLogQuerySchema, 'query'), adminAuditController.exportCsv);

router.get('/users', requirePermission('users:read_basic'), validate(listUsersQuerySchema, 'query'), adminUserController.list);
router.get('/users/:id', requirePermission('users:read_basic'), idParam(), adminUserController.detail);
router.patch('/users/:id/role', requirePermission('users:set_role'), idParam(), validate(changeRoleSchema), adminUserController.changeRole);
router.post('/users/:id/suspend', requirePermission('users:suspend_temp'), idParam(), validate(suspendUserSchema), adminUserController.suspend);
router.post('/users/:id/unsuspend', requirePermission('users:unsuspend'), idParam(), adminUserController.unsuspend);
router.post('/users/:id/force-logout', requirePermission('users:force_logout'), idParam(), adminUserController.forceLogout);
router.post('/users/:id/force-password-reset', requirePermission('users:force_password_reset'), idParam(), adminUserController.forcePasswordReset);
router.patch('/users/:id/limits', requirePermission('users:set_quota'), idParam(), validate(limitsSchema), adminUserController.setLimits);
router.patch('/users/:id/flags', requirePermission('users:set_feature_flags'), idParam(), validate(flagsSchema), adminUserController.setFlags);
router.delete('/users/:id', requirePermission('users:delete'), idParam(), validate(deleteUserSchema), adminUserController.remove);
router.post('/users/:id/restore', requirePermission('users:delete'), idParam(), adminUserController.restore);

router.get('/stats', requirePermission('stats:read'), adminOpsController.stats);
router.get('/ai/audit', requirePermission('stats:read'), adminOpsController.aiAudit);
router.get('/jobs', requirePermission('jobs:read'), validate(jobsQuerySchema, 'query'), adminOpsController.jobs);
router.post('/jobs/:id/retry', requirePermission('jobs:read'), idParam('job'), adminOpsController.retryJob);
router.delete('/jobs/:id', requirePermission('jobs:read'), idParam('job'), adminOpsController.discardJob);

router.get('/announcements', requirePermission('announcements:manage'), adminOpsController.listAnnouncements);
router.post('/announcements', requirePermission('announcements:manage'), validate(announcementCreateSchema), adminOpsController.createAnnouncement);
router.patch('/announcements/:id', requirePermission('announcements:manage'), idParam('announcement'), validate(announcementUpdateSchema), adminOpsController.updateAnnouncement);
router.delete('/announcements/:id', requirePermission('announcements:manage'), idParam('announcement'), adminOpsController.removeAnnouncement);

router.get('/settings', requirePermission('settings:manage'), adminOpsController.getSettings);
router.patch('/settings', requirePermission('settings:manage'), validate(settingsUpdateSchema), adminOpsController.updateSettings);

router.get('/reports', requirePermission('reports:read'), validate(reportsQuerySchema, 'query'), moderationController.listReports);
router.patch('/reports/:id', requirePermission('reports:resolve'), idParam('report'), validate(resolveReportSchema), moderationController.resolveReport);
router.get('/shares', requirePermission('shares:revoke_any'), validate(sharesQuerySchema, 'query'), moderationController.listShares);
router.delete('/shares/:id', requirePermission('shares:revoke_any'), idParam('share'), moderationController.revokeShare);

router.post('/users/:id/support-access', requirePermission('support_access:request'), idParam(), validate(supportAccessSchema), supportAccessController.request);
router.delete('/support-access/:grantId', requirePermission('support_access:request'), supportAccessController.revoke);
router.get('/support/users/:id/notes', requirePermission('support_access:request'), supportAccessController.notes);
router.get('/support/users/:id/notes/:noteId', requirePermission('support_access:request'), supportAccessController.note);

export default router;
