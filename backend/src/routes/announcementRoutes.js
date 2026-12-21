import { Router } from 'express';

import { adminOpsController } from '../controllers/adminOpsController.js';
import authMiddleware from '../middlewares/auth.js';
import { requireAuth } from '../middlewares/rbac.js';

const router = Router();
router.get('/active', authMiddleware, requireAuth, adminOpsController.activeAnnouncements);
export default router;
