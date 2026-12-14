import { Router } from 'express';

import attachmentController from '../controllers/attachmentController.js';
import authMiddleware from '../middlewares/auth.js';

const router = Router();

router.use(authMiddleware);
router.get('/:id', attachmentController.get);

export default router;
