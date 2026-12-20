import { Router } from 'express';

import productivityController from '../controllers/productivityController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import {
  createFocusSchema,
  focusListQuerySchema,
  habitSchema,
  journalQuerySchema,
  journalSchema,
  overviewQuerySchema,
  statsQuerySchema,
  toggleHabitSchema,
  updateHabitSchema,
  validateIdParam,
} from '../validators/productivity.js';

const router = Router();
router.use(authMiddleware);
router.get('/overview', validate(overviewQuerySchema, 'query'), productivityController.overview);
router.get('/stats', validate(statsQuerySchema, 'query'), productivityController.stats);
router.get('/focus', validate(focusListQuerySchema, 'query'), productivityController.listFocus);
router.post('/focus', writeLimiter, validate(createFocusSchema), productivityController.createFocus);
router.delete('/focus/:id', writeLimiter, validateIdParam, productivityController.removeFocus);
router.get('/habits', validate(overviewQuerySchema, 'query'), productivityController.listHabits);
router.post('/habits', writeLimiter, validate(habitSchema), productivityController.createHabit);
router.patch('/habits/:id', writeLimiter, validateIdParam, validate(updateHabitSchema), productivityController.updateHabit);
router.delete('/habits/:id', writeLimiter, validateIdParam, productivityController.removeHabit);
router.post('/habits/:id/toggle', writeLimiter, validateIdParam, validate(toggleHabitSchema), productivityController.toggleHabit);
router.get('/journal', validate(journalQuerySchema, 'query'), productivityController.journal);
router.put('/journal', writeLimiter, validate(journalSchema), productivityController.saveJournal);
export default router;
