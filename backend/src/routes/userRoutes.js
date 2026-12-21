import { Router } from 'express';

import userController from '../controllers/userController.js';
import authMiddleware from '../middlewares/auth.js';
import validate from '../middlewares/validate.js';
import { updateProfileSchema } from '../validators/user.js';

const router = Router();

router.get('/me', authMiddleware, userController.me);
router.patch('/me', authMiddleware, validate(updateProfileSchema), userController.updateMe);
router.get('/me/access-log', authMiddleware, userController.accessLog);

export default router;
