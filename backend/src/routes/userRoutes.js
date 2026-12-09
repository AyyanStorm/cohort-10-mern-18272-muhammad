import { Router } from 'express';

import userController from '../controllers/userController.js';
import authMiddleware from '../middlewares/auth.js';

const router = Router();

router.get('/me', authMiddleware, userController.me);

export default router;
