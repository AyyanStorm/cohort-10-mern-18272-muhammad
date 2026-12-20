import { logger } from '../config/logger.js';
import env from '../config/env.js';
import passwordResetTokenRepository from '../repositories/passwordResetTokenRepository.js';
import sessionRepository from '../repositories/sessionRepository.js';
import tokenRepository from '../repositories/tokenRepository.js';
import { invalidateUserAuthCache } from '../middlewares/authCache.js';
import { isSuspensionActive } from './accessControl.js';
import userRepository from '../repositories/userRepository.js';
import { AppError } from '../utils/AppError.js';
import { signAccessToken } from '../utils/jwt.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { createResetToken, hashResetToken } from '../utils/resetToken.js';
import mailer from './mailer.js';
import settingsService from './settingsService.js';

function toPublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role || 'user',
    status: user.status || 'active',
    created_at: user.created_at,
  };
}

export const authService = {
  async signup({ name, email, password }) {
    await settingsService.assertRegistrationOpen();
    const existing = await userRepository.findByEmail(email);
    if (existing) {
      throw new AppError('Email is already registered', 409, 'EMAIL_IN_USE');
    }

    const passwordHash = await hashPassword(password);
    const user = await userRepository.create({ name, email, passwordHash });

    // Signing up logs the user in: the same token/cookie flow as login, so the
    // client never has to send a second request with the password it just typed.
    const { token, jti, expiresAt } = signAccessToken(user);
    await sessionRepository.create({ userId: user.id, jti, expiresAt });
    logger.info({ event: 'auth.signup', userId: user.id, jti }, 'user signed up');
    return { user: toPublicUser(user), token };
  },

  async login({ email, password }) {
    const user = await userRepository.findByEmail(email);
    const passwordMatches = user ? await verifyPassword(password, user.password_hash) : false;

    if (!user || !passwordMatches) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    if (user.status === 'deleted' || user.deleted_at) {
      throw new AppError('This account has been deleted.', 403, 'ACCOUNT_DELETED');
    }
    if (isSuspensionActive(user)) {
      const until = user.suspended_until ? new Date(user.suspended_until).toISOString() : null;
      const reason = user.suspended_reason || 'No reason provided';
      const message = until
        ? `Your account is suspended until ${until.slice(0, 10)}. Reason: ${reason}. Contact support.`
        : `Your account is suspended. Reason: ${reason}. Contact support.`;
      throw new AppError(message, 403, 'ACCOUNT_SUSPENDED', true, { until, reason });
    }

    await userRepository.touchLastLogin(user.id);
    const { token, jti, expiresAt } = signAccessToken(user);
    await sessionRepository.create({ userId: user.id, jti, expiresAt });
    logger.info({ event: 'auth.login', userId: user.id, jti }, 'user logged in');

    return { token, user: toPublicUser(user) };
  },

  async logout({ jti, userId, exp }) {
    if (!jti) {
      throw new AppError('Token is missing an id', 400, 'INVALID_TOKEN');
    }

    await tokenRepository.revoke({
      jti,
      userId,
      expiresAt: new Date(exp * 1000),
    });
    await sessionRepository.revokeByJti(jti);

    logger.info({ event: 'auth.logout', userId, jti }, 'user logged out');
  },

  /**
   * Always resolves successfully and always answers the same way, whether or
   * not the address is registered — the caller must not be able to enumerate
   * accounts.
   */
  async forgotPassword({ email }) {
    const user = await userRepository.findByEmail(email);

    if (user) {
      const { token, hash } = createResetToken();
      const expiresAt = new Date(Date.now() + env.passwordResetTtlMinutes * 60_000);

      // Only the newest link works: previous unused links are burned here.
      await passwordResetTokenRepository.invalidateForUser(user.id);
      await passwordResetTokenRepository.create({
        userId: user.id,
        tokenHash: hash,
        expiresAt,
      });

      const resetUrl = `${env.clientUrl.replace(/\/$/, '')}/reset?token=${token}`;
      await mailer.sendPasswordResetEmail({
        to: user.email,
        resetUrl,
        expiresInMinutes: env.passwordResetTtlMinutes,
      });

      logger.info({ event: 'auth.password_reset_requested', userId: user.id }, 'reset requested');
    } else {
      logger.info({ event: 'auth.password_reset_unknown_email' }, 'reset requested for unknown email');
    }

    return { message: 'If that email is registered, a reset link is on its way.' };
  },

  async resetPassword({ token, password }) {
    const tokenHash = hashResetToken(token);
    const row = await passwordResetTokenRepository.findUsableByHash(tokenHash);

    if (!row) {
      throw new AppError('This reset link is invalid or has expired', 400, 'INVALID_RESET_TOKEN');
    }

    const passwordHash = await hashPassword(password);

    await passwordResetTokenRepository.runInTransaction(async (trx) => {
      // Conditional update: if another request got there first, affected = 0 and
      // this attempt is rejected instead of resetting twice.
      const consumed = await passwordResetTokenRepository.consume(row.id, trx);
      if (!consumed) {
        throw new AppError('This reset link has already been used', 400, 'INVALID_RESET_TOKEN');
      }

      await userRepository.updatePassword(trx, row.user_id, passwordHash);
      await passwordResetTokenRepository.invalidateForUser(row.user_id, trx);
    });

    invalidateUserAuthCache(row.user_id);
    logger.info({ event: 'auth.password_reset', userId: row.user_id }, 'password reset completed');
    return { message: 'Password updated. Log in with your new password.' };
  },
};

export default authService;
