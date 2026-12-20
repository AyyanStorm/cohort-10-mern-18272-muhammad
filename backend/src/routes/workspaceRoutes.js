import { Router } from 'express';

import workspaceController from '../controllers/workspaceController.js';
import authMiddleware from '../middlewares/auth.js';
import { writeLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import { createWorkspaceSchema, updateWorkspaceSchema } from '../validators/workspace.js';

const router = Router();

router.use(authMiddleware);

router.get('/', workspaceController.list);
router.post('/', writeLimiter, validate(createWorkspaceSchema), workspaceController.create);
router.patch('/:id', writeLimiter, validate(updateWorkspaceSchema), workspaceController.update);
router.delete('/:id', writeLimiter, workspaceController.remove);

export default router;
