import { Router } from 'express';

import canvasController from '../controllers/canvasController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import { createCanvasSchema, updateCanvasSchema, validateCanvasIdParam } from '../validators/canvas.js';

const router = Router();
router.use(authMiddleware);
router.get('/', canvasController.list);
router.post('/', writeLimiter, validate(createCanvasSchema), canvasController.create);
router.get('/:id', validateCanvasIdParam, canvasController.get);
router.patch('/:id', writeLimiter, validateCanvasIdParam, validate(updateCanvasSchema), canvasController.update);
router.delete('/:id', writeLimiter, validateCanvasIdParam, canvasController.remove);
export default router;
