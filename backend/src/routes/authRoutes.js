import { Router } from 'express';

import authController from '../controllers/authController.js';
import authMiddleware from '../middlewares/auth.js';
import { authRateLimiter } from '../middlewares/rateLimit.js';
import validate from '../middlewares/validate.js';
import {
  backupCodesSchema,
  disableTwoFactorSchema,
  enableTwoFactorSchema,
  forgotPasswordSchema,
  loginSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  setupTwoFactorSchema,
  signupSchema,
  supabaseLoginSchema,
  verifyEmailSchema,
  verifyTwoFactorLoginSchema,
} from '../validators/auth.js';

const router = Router();

router.post('/signup', authRateLimiter, validate(signupSchema), authController.signup);
router.post('/login', authRateLimiter, validate(loginSchema), authController.login);
router.post(
  '/login/2fa',
  authRateLimiter,
  validate(verifyTwoFactorLoginSchema),
  authController.verifyTwoFactorLogin,
);
router.get('/2fa/status', authMiddleware, authController.twoFactorStatus);
router.post(
  '/2fa/setup',
  authMiddleware,
  authRateLimiter,
  validate(setupTwoFactorSchema),
  authController.setupTwoFactor,
);
router.post(
  '/2fa/enable',
  authMiddleware,
  authRateLimiter,
  validate(enableTwoFactorSchema),
  authController.enableTwoFactor,
);
router.post(
  '/2fa/disable',
  authMiddleware,
  authRateLimiter,
  validate(disableTwoFactorSchema),
  authController.disableTwoFactor,
);
router.post(
  '/2fa/backup-codes',
  authMiddleware,
  authRateLimiter,
  validate(backupCodesSchema),
  authController.regenerateBackupCodes,
);
// OAuth callbacks exchange a Supabase access token for our own httpOnly session.
router.post('/supabase', authRateLimiter, validate(supabaseLoginSchema), authController.supabaseLogin);
router.post('/verify-email', authRateLimiter, validate(verifyEmailSchema), authController.verifyEmail);
router.post(
  '/resend-verification',
  authRateLimiter,
  validate(resendVerificationSchema),
  authController.resendVerification,
);
router.post('/forgot-password', authRateLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/reset-password', authRateLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.post('/logout', authMiddleware, authController.logout);
router.post('/refresh', authRateLimiter, authController.refresh);

export default router;
