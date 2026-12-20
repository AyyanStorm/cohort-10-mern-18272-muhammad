import { Router } from 'express';

import databaseViewController from '../controllers/databaseViewController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import {
  createDatabaseViewSchema,
  updateDatabaseViewSchema,
  validateViewIdParam,
} from '../validators/databaseView.js';

const router = Router();
router.use(authMiddleware);
router.get('/', databaseViewController.list);
router.post('/', writeLimiter, validate(createDatabaseViewSchema), databaseViewController.create);
router.get('/:id/rows', validateViewIdParam, databaseViewController.rows);
router.patch('/:id', writeLimiter, validateViewIdParam, validate(updateDatabaseViewSchema), databaseViewController.update);
router.delete('/:id', writeLimiter, validateViewIdParam, databaseViewController.remove);
export default router;
