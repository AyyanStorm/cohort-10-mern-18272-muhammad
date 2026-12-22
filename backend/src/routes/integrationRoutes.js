import { Router } from 'express';

import * as integrationController from '../controllers/integrationController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';

const router = Router();

router.get('/', authMiddleware, integrationController.listCatalog);
router.get('/connections', authMiddleware, integrationController.listConnections);
router.post('/:provider/connect', authMiddleware, writeLimiter, integrationController.connect);
router.get('/:provider/callback', integrationController.callback);
router.delete('/connections/:provider', authMiddleware, writeLimiter, integrationController.disconnect);

export default router;
