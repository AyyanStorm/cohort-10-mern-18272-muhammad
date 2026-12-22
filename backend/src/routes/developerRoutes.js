import { Router } from 'express';

import * as developerController from '../controllers/developerController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import { createApiKeySchema, createWebhookSchema } from '../validators/developer.js';

const router = Router();
router.use(authMiddleware);

router.get('/api-keys', developerController.listApiKeys);
router.post('/api-keys', writeLimiter, validate(createApiKeySchema), developerController.createApiKey);
router.delete('/api-keys/:id', writeLimiter, validateIdParam, developerController.revokeApiKey);
router.post('/api-keys/:id/rotate', writeLimiter, validateIdParam, developerController.rotateApiKey);

router.get('/webhooks', developerController.listWebhooks);
router.post('/webhooks', writeLimiter, validate(createWebhookSchema), developerController.createWebhook);
router.delete('/webhooks/:id', writeLimiter, validateIdParam, developerController.removeWebhook);
router.post('/webhooks/:id/rotate-secret', writeLimiter, validateIdParam, developerController.rotateWebhookSecret);
router.get('/webhooks/:id/deliveries', validateIdParam, developerController.listWebhookDeliveries);

export default router;
