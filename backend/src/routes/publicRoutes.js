import { Router } from 'express';

import moderationController from '../controllers/moderationController.js';
import sharingController from '../controllers/sharingController.js';
import { publicReportLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import { reportPublicShareSchema } from '../validators/moderation.js';
import { unlockShareSchema } from '../validators/sharing.js';

const router = Router();
router.get('/shares/:token', sharingController.getPublicShare);
router.post('/shares/:token/unlock', publicReportLimiter, validate(unlockShareSchema), sharingController.unlockPublicShare);
router.post('/shares/:token/report', publicReportLimiter, validate(reportPublicShareSchema), moderationController.reportPublicShare);
export default router;
