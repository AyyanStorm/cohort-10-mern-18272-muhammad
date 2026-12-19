import { Router } from 'express';

import eventController from '../controllers/eventController.js';
import authMiddleware from '../middlewares/auth.js';
import validate from '../middlewares/validate.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import {
  createEventSchema,
  listEventsQuerySchema,
  updateEventSchema,
  upcomingEventsQuerySchema,
  validateEventIdParam,
} from '../validators/event.js';

const router = Router();

router.use(authMiddleware);

router.get('/', validate(listEventsQuerySchema, 'query'), eventController.list);
router.get('/upcoming', validate(upcomingEventsQuerySchema, 'query'), eventController.upcoming);
router.post('/', writeLimiter, validate(createEventSchema), eventController.create);
router.get('/:id', validateEventIdParam, eventController.get);
router.patch(
  '/:id',
  writeLimiter,
  validateEventIdParam,
  validate(updateEventSchema),
  eventController.update,
);
router.delete('/:id', writeLimiter, validateEventIdParam, eventController.remove);

export default router;
