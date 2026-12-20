import { Router } from 'express';

import moderationController from '../controllers/moderationController.js';
import { publicReportLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import { reportPublicShareSchema } from '../validators/moderation.js';

const router = Router();
router.get('/shares/:token', moderationController.getPublicShare);
router.post('/shares/:token/report', publicReportLimiter, validate(reportPublicShareSchema), moderationController.reportPublicShare);
export default router;
