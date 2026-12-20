import { Router } from 'express';

import adminAuditController from '../controllers/adminAuditController.js';
import adminUserController from '../controllers/adminUserController.js';
import authMiddleware from '../middlewares/auth.js';
import { requireAuth, requirePermission } from '../middlewares/rbac.js';
import { adminRateLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import { auditLogQuerySchema, changeRoleSchema, deleteUserSchema, flagsSchema, idParam, limitsSchema, listUsersQuerySchema, suspendUserSchema } from '../validators/admin.js';

const router = Router();
router.use(authMiddleware, requireAuth, adminRateLimiter);

router.get('/audit-logs', requirePermission('auditlog:read_own'), validate(auditLogQuerySchema, 'query'), adminAuditController.list);
router.get('/audit-logs/export', requirePermission('auditlog:export'), validate(auditLogQuerySchema, 'query'), adminAuditController.exportCsv);

export default router;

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
