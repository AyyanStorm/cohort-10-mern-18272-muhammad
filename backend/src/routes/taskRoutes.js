import { Router } from 'express';

import taskController from '../controllers/taskController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import {
  bulkTaskSchema,
  createTaskSchema,
  listTasksQuerySchema,
  updateTaskSchema,
  validateTaskIdParam,
} from '../validators/task.js';

const router = Router();

router.use(authMiddleware);

router.get('/', validate(listTasksQuerySchema, 'query'), taskController.list);
router.get('/summary', taskController.summary);
router.get('/meta', taskController.meta);
router.post('/', writeLimiter, validate(createTaskSchema), taskController.create);
router.post('/bulk', writeLimiter, validate(bulkTaskSchema), taskController.bulk);
router.get('/:id', validateTaskIdParam, taskController.get);
router.patch('/:id', writeLimiter, validateTaskIdParam, validate(updateTaskSchema), taskController.update);
router.delete('/:id', writeLimiter, validateTaskIdParam, taskController.remove);
router.post('/:id/restore', writeLimiter, validateTaskIdParam, taskController.restore);
router.delete('/:id/permanent', writeLimiter, validateTaskIdParam, taskController.permanentRemove);
router.post('/:id/archive', writeLimiter, validateTaskIdParam, taskController.archive);
router.post('/:id/unarchive', writeLimiter, validateTaskIdParam, taskController.unarchive);
router.post('/:id/duplicate', writeLimiter, validateTaskIdParam, taskController.duplicate);
router.post('/:id/convert-to-note', writeLimiter, validateTaskIdParam, taskController.convertToNote);

export default router;
