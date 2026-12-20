import { Router } from 'express';

import tagController from '../controllers/tagController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import { tagNameSchema, tagUpdateSchema } from '../validators/tag.js';

const router = Router();

router.use(authMiddleware);

router.get('/', tagController.list);
router.post('/', writeLimiter, validate(tagNameSchema), tagController.create);
router.patch(
  '/:id',
  writeLimiter,
  validateIdParam,
  validate(tagUpdateSchema),
  tagController.rename,
);
router.delete('/:id', writeLimiter, validateIdParam, tagController.remove);

export default router;
