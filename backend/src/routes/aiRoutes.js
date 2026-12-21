import { Router } from 'express';

import aiController from '../controllers/aiController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import { requireAuth, requirePermission } from '../middlewares/rbac.js';
import validate from '../middlewares/validate.js';
import { aiNoteGenerateSchema, aiUsageQuerySchema, aiWritingSchema } from '../validators/ai.js';

const router = Router();
router.use(authMiddleware, requireAuth, requirePermission('ai:use'));

router.get('/status', aiController.status);
router.get('/usage', validate(aiUsageQuerySchema, 'query'), aiController.usage);
router.post('/index/rebuild', writeLimiter, aiController.rebuildIndex);
router.post('/writing', writeLimiter, validate(aiWritingSchema), aiController.writing);
router.post('/notes/generate', writeLimiter, validate(aiNoteGenerateSchema), aiController.generateNoteDraft);

export default router;
