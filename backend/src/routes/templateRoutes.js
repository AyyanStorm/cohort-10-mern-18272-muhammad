import { Router } from 'express';

import templateController from '../controllers/templateController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate, { validateIdParam } from '../middlewares/validate.js';
import { templatePayloadSchema } from '../validators/template.js';

const router = Router();
router.use(authMiddleware);

router.get('/', templateController.list);
router.post('/', writeLimiter, validate(templatePayloadSchema), templateController.create);
router.put('/:id', writeLimiter, validateIdParam, validate(templatePayloadSchema), templateController.update);
router.delete('/:id', writeLimiter, validateIdParam, templateController.remove);
router.post('/:id/apply', writeLimiter, validateIdParam, templateController.apply);

export default router;
