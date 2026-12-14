import { Router } from 'express';

import authController from '../controllers/authController.js';
import authMiddleware from '../middlewares/auth.js';
import { authRateLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import { forgotPasswordSchema, loginSchema, resetPasswordSchema, signupSchema } from '../validators/auth.js';

const router = Router();

router.post('/signup', authRateLimiter, validate(signupSchema), authController.signup);
router.post('/login', authRateLimiter, validate(loginSchema), authController.login);
router.post('/forgot-password', authRateLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/reset-password', authRateLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.post('/logout', authMiddleware, authController.logout);

export default router;
