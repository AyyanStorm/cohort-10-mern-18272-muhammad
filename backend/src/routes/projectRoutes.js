import { Router } from 'express';

import projectController from '../controllers/projectController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import {
  createColumnSchema,
  createProjectSchema,
  moveTaskSchema,
  updateColumnSchema,
  updateProjectSchema,
  validateColumnIdParam,
  validateProjectIdParam,
  validateTaskIdParam,
} from '../validators/project.js';

const router = Router();
router.use(authMiddleware);

router.get('/', projectController.list);
router.post('/', writeLimiter, validate(createProjectSchema), projectController.create);
router.get('/:id', validateProjectIdParam, projectController.get);
router.patch('/:id', writeLimiter, validateProjectIdParam, validate(updateProjectSchema), projectController.update);
router.delete('/:id', writeLimiter, validateProjectIdParam, projectController.remove);
router.post('/:id/archive', writeLimiter, validateProjectIdParam, projectController.archive);
router.post('/:id/unarchive', writeLimiter, validateProjectIdParam, projectController.unarchive);
router.post('/:id/duplicate', writeLimiter, validateProjectIdParam, projectController.duplicate);

router.get('/:id/tasks', validateProjectIdParam, projectController.tasks);
router.post('/:id/tasks/:taskId/move', writeLimiter, validateProjectIdParam, validateTaskIdParam, validate(moveTaskSchema), projectController.moveTask);

router.post('/:id/columns', writeLimiter, validateProjectIdParam, validate(createColumnSchema), projectController.createColumn);
router.patch('/:id/columns/:columnId', writeLimiter, validateProjectIdParam, validateColumnIdParam, validate(updateColumnSchema), projectController.updateColumn);
router.delete('/:id/columns/:columnId', writeLimiter, validateProjectIdParam, validateColumnIdParam, projectController.removeColumn);

export default router;
