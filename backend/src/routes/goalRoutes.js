import { Router } from 'express';

import goalController from '../controllers/goalController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import {
  createGoalSchema,
  listGoalsQuerySchema,
  updateGoalSchema,
  validateGoalIdParam,
} from '../validators/goal.js';

const router = Router();

router.use(authMiddleware);

router.get('/', validate(listGoalsQuerySchema, 'query'), goalController.list);
router.post('/', writeLimiter, validate(createGoalSchema), goalController.create);
router.patch(
  '/:id',
  writeLimiter,
  validateGoalIdParam,
  validate(updateGoalSchema),
  goalController.update,
);
router.delete('/:id', writeLimiter, validateGoalIdParam, goalController.remove);

export default router;
