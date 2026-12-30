import { logger } from '../config/logger.js';
import { invalidateUserAuthCache } from '../middlewares/authCache.js';
import passwordResetTokenRepository from '../repositories/passwordResetTokenRepository.js';
import sessionRepository from '../repositories/sessionRepository.js';
import tokenRepository from '../repositories/tokenRepository.js';
import userRepository from '../repositories/userRepository.js';
import { AppError } from '../utils/AppError.js';
import { signAccessToken, signRefreshToken } from '../utils/jwt.js';
import { hashPassword, verifyPassword } from '../utils/password.js';

function toProfile(user) {
  return {
    ...user,
    aiSuggestionsEnabled: Boolean(user.ai_suggestions_enabled),
    email_verified: Boolean(user.email_verified_at),
  };
}

export const userService = {
  async getProfile(userId) {
    const user = await userRepository.findProfileById(userId);
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }
    return toProfile(user);
  },

  /**
   * Updates name / email / AI preference and optionally changes the password.
   *
   * An email or password change signs out every other session. There is no
   * table of issued sessions to blacklist, so this bumps users.token_version —
   * every JWT signed before today stops matching (the password-reset
   * mechanism). The requesting session is rotated in place: its old jti is
   * added to revoked_tokens and a fresh token is returned for the caller to
   * store, so the device that made the change stays logged in.
   */
  async updateProfile(userId, payload, { jti, exp } = {}) {
    const current = await userRepository.findByIdWithPassword(userId);
    if (!current) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }

    const patch = {};
    let emailChanged = false;
    let passwordChanged = false;

    if (payload.aiSuggestionsEnabled !== undefined) {
      patch.ai_suggestions_enabled = payload.aiSuggestionsEnabled;
    }

    if (payload.name !== undefined) {
      patch.name = payload.name;
    }

    if (payload.email !== undefined) {
      const email = payload.email.toLowerCase();
      if (email !== current.email.toLowerCase()) {
        const existing = await userRepository.findByEmail(email);
        if (existing && existing.id !== userId) {
          throw new AppError('That email is already registered', 409, 'EMAIL_IN_USE');
        }
        patch.email = email;
        emailChanged = true;
        // A new address has not been verified yet; the profile banner offers resend.
        patch.email_verified_at = null;
      }
    }

    if (payload.newPassword !== undefined) {
      const matches = await verifyPassword(payload.currentPassword, current.password_hash);
      if (!matches) {
        throw new AppError('Current password is incorrect', 400, 'INVALID_CURRENT_PASSWORD');
      }
      patch.password_hash = await hashPassword(payload.newPassword);
      passwordChanged = true;
    }

    const rotateSession = emailChanged || passwordChanged;
    const updated = await userRepository.updateProfile(userId, patch, {
      bumpTokenVersion: rotateSession,
    });
    if (rotateSession) invalidateUserAuthCache(userId);

    let token;
    let refreshToken;
    if (rotateSession) {
      if (jti) {
        // The old token for this session is retired like the others; only the
        // freshly issued one below stays valid.
        await tokenRepository.revoke({
          jti,
          userId,
          expiresAt: exp ? new Date(exp * 1000) : new Date(Date.now() + 60 * 60 * 1000),
        });
      }
      if (passwordChanged) {
        // Any outstanding reset link belongs to the old password.
        await passwordResetTokenRepository.invalidateForUser(userId);
      }

      const account = await userRepository.findAuthById(userId);
      const user = {
        id: userId,
        email: updated.email,
        token_version: account?.token_version ?? 0,
      };
      const refresh = signRefreshToken(user);
      const signed = signAccessToken(user, { sid: refresh.jti });
      token = signed.token;
      refreshToken = refresh.token;
      await sessionRepository.revokeAllForUser(userId);
      await sessionRepository.create({ userId, jti: refresh.jti, expiresAt: refresh.expiresAt });

      logger.info(
        { event: 'auth.sessions_rotated', userId, emailChanged, passwordChanged },
        'email/password changed; other sessions signed out',
      );
    }

    return { user: toProfile(updated), ...(token ? { token, refreshToken } : {}) };
  },
};

export default userService;
