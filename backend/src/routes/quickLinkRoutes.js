import { Router } from 'express';

import quickLinkController from '../controllers/quickLinkController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import {
  createQuickLinkSchema,
  updateQuickLinkSchema,
  validateQuickLinkIdParam,
} from '../validators/quickLink.js';

const router = Router();

router.use(authMiddleware);

router.get('/', quickLinkController.list);
router.post('/', writeLimiter, validate(createQuickLinkSchema), quickLinkController.create);
router.patch(
  '/:id',
  writeLimiter,
  validateQuickLinkIdParam,
  validate(updateQuickLinkSchema),
  quickLinkController.update,
);
router.delete('/:id', writeLimiter, validateQuickLinkIdParam, quickLinkController.remove);

export default router;
