import { Router } from 'express';

import adminAuditController from '../controllers/adminAuditController.js';
import authMiddleware from '../middlewares/auth.js';
import { requireAuth, requirePermission } from '../middlewares/rbac.js';
import { adminRateLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import { auditLogQuerySchema } from '../validators/admin.js';

const router = Router();
router.use(authMiddleware, requireAuth, adminRateLimiter);

router.get('/audit-logs', requirePermission('auditlog:read_own'), validate(auditLogQuerySchema, 'query'), adminAuditController.list);
router.get('/audit-logs/export', requirePermission('auditlog:export'), validate(auditLogQuerySchema, 'query'), adminAuditController.exportCsv);

export default router;
