import { Router } from 'express';

import * as automationController from '../controllers/automationController.js';
import { publicReportLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import { inboundEmailSchema, inboundShareSchema } from '../validators/automation.js';

const router = Router();

router.post('/email/:token', publicReportLimiter, validate(inboundEmailSchema), automationController.inboundEmail);
router.post('/share/:token', publicReportLimiter, validate(inboundShareSchema), automationController.inboundShare);

export default router;
