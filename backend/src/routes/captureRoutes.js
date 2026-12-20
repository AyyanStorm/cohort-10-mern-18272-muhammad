import { Router } from 'express';

import captureController from '../controllers/captureController.js';
import { captureAuthMiddleware, jwtOnlyMiddleware } from '../middlewares/captureAuth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import {
  captureSchema,
  createCaptureTokenSchema,
  listCaptureItemsQuerySchema,
  updateCaptureItemSchema,
  validateCaptureIdParam,
} from '../validators/capture.js';

const router = Router();
router.get('/tokens', jwtOnlyMiddleware, captureController.listTokens);
router.post('/tokens', jwtOnlyMiddleware, writeLimiter, validate(createCaptureTokenSchema), captureController.createToken);
router.delete('/tokens/:id', jwtOnlyMiddleware, writeLimiter, validateCaptureIdParam, captureController.revokeToken);
router.post('/', captureAuthMiddleware, writeLimiter, validate(captureSchema), captureController.capture);
router.get('/items', captureAuthMiddleware, validate(listCaptureItemsQuerySchema, 'query'), captureController.listItems);
router.patch('/items/:id', captureAuthMiddleware, writeLimiter, validateCaptureIdParam, validate(updateCaptureItemSchema), captureController.updateItem);
router.delete('/items/:id', captureAuthMiddleware, writeLimiter, validateCaptureIdParam, captureController.removeItem);
export default router;
