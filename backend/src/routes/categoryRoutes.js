import { Router } from 'express';

import categoryController from '../controllers/categoryController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import { categoryNameSchema, categoryUpdateSchema } from '../validators/category.js';

const router = Router();

router.use(authMiddleware);

router.get('/', categoryController.list);
router.post('/', writeLimiter, validate(categoryNameSchema), categoryController.create);
router.patch(
  '/:id',
  writeLimiter,
  validateIdParam,
  validate(categoryUpdateSchema),
  categoryController.rename,
);
router.delete('/:id', writeLimiter, validateIdParam, categoryController.remove);

export default router;
