import { logger } from '../config/logger.js';
import env from '../config/env.js';
import emailVerificationTokenRepository from '../repositories/emailVerificationTokenRepository.js';
import passwordResetTokenRepository from '../repositories/passwordResetTokenRepository.js';
import sessionRepository from '../repositories/sessionRepository.js';
import tokenRepository from '../repositories/tokenRepository.js';
import twoFactorRepository from '../repositories/twoFactorRepository.js';
import { invalidateUserAuthCache, getAuthAccount } from '../middlewares/authCache.js';
import { isSuspensionActive } from './accessControl.js';
import userRepository from '../repositories/userRepository.js';
import { AppError } from '../utils/AppError.js';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt.js';
import { hashPassword, verifyPassword } from '../utils/password.js';
import { createResetToken, hashResetToken } from '../utils/resetToken.js';
import {
  buildOtpAuthUri,
  decryptSecret,
  encryptSecret,
  generateBackupCodes,
  generateSecret,
  hashBackupCode,
  normalizeBackupCode,
  signTwoFactorChallenge,
  verifyTotp,
  verifyTwoFactorChallenge,
} from '../utils/twoFactor.js';
import mailer from './mailer.js';
import settingsService from './settingsService.js';
import supabaseAuthService from './supabaseAuthService.js';

function toPublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role || 'user',
    status: user.status || 'active',
    avatar_url: user.avatar_url || null,
    auth_provider: user.auth_provider || null,
    email_verified: Boolean(user.email_verified_at),
    created_at: user.created_at,
  };
}

function isDuplicateEntry(error) {
  return error?.code === 'ER_DUP_ENTRY' || error?.errno === 1062;
}

function assertCanSignIn(user) {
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
  if (env.requireEmailVerification && !user.email_verified_at) {
    throw new AppError(
      'Verify your email address before logging in. Check your inbox for the verification link.',
      403,
      'EMAIL_NOT_VERIFIED',
    );
  }
}

function buildSessionTokens(user) {
  const refresh = signRefreshToken(user);
  const access = signAccessToken(user, { sid: refresh.jti });
  return {
    token: access.token,
    jti: access.jti,
    expiresAt: access.expiresAt,
    refreshToken: refresh.token,
    refreshJti: refresh.jti,
    refreshExpiresAt: refresh.expiresAt,
  };
}

async function createSessionTokens(user) {
  const session = buildSessionTokens(user);
  await sessionRepository.create({
    userId: user.id,
    jti: session.refreshJti,
    expiresAt: session.refreshExpiresAt,
  });
  return session;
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

    // Best-effort: a mail outage must not discard the account. The link is
    // logged by the mailer when SMTP is not configured.
    await this.sendVerificationEmail(user);

    // Signing up logs the user in: the same token/cookie flow as login, so the
    // client never has to send a second request with the password it just typed.
    const session = await createSessionTokens(user);
    logger.info({ event: 'auth.signup', userId: user.id, jti: session.jti }, 'user signed up');
    return { user: toPublicUser(user), token: session.token, refreshToken: session.refreshToken };
  },

  async login({ email, password }) {
    const user = await userRepository.findByEmail(email);
    const passwordMatches = user ? await verifyPassword(password, user.password_hash) : false;

    if (!user || !passwordMatches) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    assertCanSignIn(user);

    if (user.two_factor_enabled_at && user.two_factor_secret) {
      const challenge = signTwoFactorChallenge(user);
      logger.info({ event: 'auth.two_factor_challenge', userId: user.id }, 'two-factor challenge issued');
      return { requiresTwoFactor: true, challengeToken: challenge.token };
    }

    await userRepository.touchLastLogin(user.id);
    const session = await createSessionTokens(user);
    logger.info({ event: 'auth.login', userId: user.id, jti: session.jti }, 'user logged in');

    return { token: session.token, refreshToken: session.refreshToken, user: toPublicUser(user) };
  },

  /**
   * Exchanges a verified Supabase OAuth identity for the application's own
   * httpOnly session cookie. Supabase access tokens are only accepted here and
   * are verified server-side; client-supplied user ids are never trusted.
   */
  async loginWithSupabase({ accessToken }) {
    const identity = await supabaseAuthService.verifyAccessToken(accessToken);

    let user = await userRepository.findBySupabaseId(identity.id);
    let created = false;
    let linked = false;

    if (!user) {
      const existing = await userRepository.findByEmail(identity.email);

      if (existing) {
        if (existing.supabase_user_id && existing.supabase_user_id !== identity.id) {
          throw new AppError(
            'This email is already linked to a different sign-in account. Log in the way you originally signed up.',
            409,
            'ACCOUNT_LINK_CONFLICT',
          );
        }
        if (!identity.emailVerified) {
          throw new AppError(
            'An account with this email already exists. Verify your email with the provider before linking it.',
            409,
            'ACCOUNT_LINK_REQUIRES_VERIFIED_EMAIL',
          );
        }
        user = await userRepository.linkSupabase({
          userId: existing.id,
          supabaseUserId: identity.id,
          authProvider: identity.provider,
          avatarUrl: identity.avatarUrl,
        });
        linked = true;
      } else {
        try {
          user = await userRepository.createSocial({
            name: identity.name,
            email: identity.email,
            supabaseUserId: identity.id,
            avatarUrl: identity.avatarUrl,
            authProvider: identity.provider,
            emailVerifiedAt: identity.emailVerified ? new Date() : null,
          });
          created = true;
        } catch (error) {
          if (!isDuplicateEntry(error)) throw error;
          // Two first-time callbacks can race. Re-read the winning row and only
          // link when the identity matches safely.
          user = await userRepository.findBySupabaseId(identity.id);
          if (!user) {
            const raced = await userRepository.findByEmail(identity.email);
            if (!raced) throw error;
            if (
              !identity.emailVerified ||
              (raced.supabase_user_id && raced.supabase_user_id !== identity.id)
            ) {
              throw new AppError(
                'An account with this email already exists. Log in the way you originally signed up.',
                409,
                'ACCOUNT_LINK_CONFLICT',
              );
            }
            user = await userRepository.linkSupabase({
              userId: raced.id,
              supabaseUserId: identity.id,
              authProvider: identity.provider,
              avatarUrl: identity.avatarUrl,
            });
            linked = true;
          }
        }
      }
    } else if (identity.avatarUrl && !user.avatar_url) {
      user = await userRepository.updateAvatarIfMissing(user.id, identity.avatarUrl);
    }

    if (!user) {
      throw new AppError('Could not create or find that account', 500, 'SOCIAL_ACCOUNT_FAILED');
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
    if (env.requireEmailVerification && !user.email_verified_at) {
      throw new AppError('Verify your email address before logging in.', 403, 'EMAIL_NOT_VERIFIED');
    }

    await userRepository.touchLastLogin(user.id);
    const session = await createSessionTokens(user);
    logger.info(
      {
        event: 'auth.supabase_login',
        userId: user.id,
        provider: identity.provider,
        created,
        linked,
        privateRelay: identity.isPrivateRelay,
        jti: session.jti,
      },
      'user logged in with Supabase OAuth',
    );

    return { token: session.token, refreshToken: session.refreshToken, user: toPublicUser(user) };
  },

  async logout({ jti, sid, userId, exp }) {
    if (!jti) {
      throw new AppError('Token is missing an id', 400, 'INVALID_TOKEN');
    }

    await tokenRepository.revoke({
      jti,
      userId,
      expiresAt: new Date(exp * 1000),
    });
    await sessionRepository.revokeByJti(sid || jti);

    logger.info({ event: 'auth.logout', userId, jti }, 'user logged out');
  },

  async refresh({ refreshToken }) {
    if (!refreshToken) {
      throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
    }

    let payload;
    try {
      payload = verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError('Your session has expired. Please log in again.', 401, 'INVALID_REFRESH_TOKEN');
    }

    if (!payload?.jti || (await tokenRepository.isRevoked(payload.jti))) {
      throw new AppError('Your session has ended. Please log in again.', 401, 'TOKEN_REVOKED');
    }

    const userId = Number(payload.sub);
    const account = await getAuthAccount(userId);
    if (!account || Number(account.token_version) !== Number(payload.ver ?? 0)) {
      throw new AppError('Your session has ended. Please log in again.', 401, 'TOKEN_REVOKED');
    }
    if (account.status === 'deleted' || account.deleted_at) {
      throw new AppError('This account has been deleted.', 403, 'ACCOUNT_DELETED');
    }
    if (isSuspensionActive(account)) {
      const until = account.suspended_until ? new Date(account.suspended_until).toISOString() : null;
      const reason = account.suspended_reason || 'No reason provided';
      const message = until
        ? `Your account is suspended until ${until.slice(0, 10)}. Reason: ${reason}. Contact support.`
        : `Your account is suspended. Reason: ${reason}. Contact support.`;
      throw new AppError(message, 403, 'ACCOUNT_SUSPENDED', true, { until, reason });
    }

    const next = buildSessionTokens(account);
    const rotated = await sessionRepository.rotate({
      userId,
      oldJti: payload.jti,
      oldExpiresAt: new Date(payload.exp * 1000),
      newJti: next.refreshJti,
      newExpiresAt: next.refreshExpiresAt,
    });
    if (!rotated) {
      throw new AppError('Your session has ended. Please log in again.', 401, 'INVALID_REFRESH_TOKEN');
    }

    logger.info({ event: 'auth.refresh', userId, jti: next.jti }, 'session refreshed');
    return { token: next.token, refreshToken: next.refreshToken };
  },

  async verifyTwoFactorLogin({ challengeToken, code }) {
    let payload;
    try {
      payload = verifyTwoFactorChallenge(challengeToken);
    } catch {
      throw new AppError('Your verification session expired. Log in again.', 401, 'INVALID_TWO_FACTOR_CHALLENGE');
    }
    if (await tokenRepository.isRevoked(payload.jti)) {
      throw new AppError('This verification request was already used. Log in again.', 401, 'INVALID_TWO_FACTOR_CHALLENGE');
    }

    const user = await twoFactorRepository.findSecurityById(Number(payload.sub));
    if (
      !user ||
      !user.two_factor_enabled_at ||
      !user.two_factor_secret ||
      Number(user.token_version ?? 0) !== Number(payload.ver ?? 0)
    ) {
      throw new AppError('Your verification session is no longer valid. Log in again.', 401, 'INVALID_TWO_FACTOR_CHALLENGE');
    }
    assertCanSignIn(user);

    const secret = decryptSecret(user.two_factor_secret);
    if (!secret) {
      throw new AppError('Two-factor authentication needs to be set up again.', 400, 'TWO_FACTOR_NOT_SETUP');
    }

    const step = verifyTotp(secret, code);
    let method = 'totp';
    if (step !== null) {
      const advanced = await twoFactorRepository.advanceLastStep(user.id, step);
      if (!advanced) {
        throw new AppError('That code was already used. Wait for the next code.', 401, 'TWO_FACTOR_CODE_USED');
      }
    } else if (normalizeBackupCode(code).length === 8) {
      const consumed = await twoFactorRepository.consumeBackupCode(user.id, hashBackupCode(code));
      if (!consumed) {
        throw new AppError('That backup code has already been used or is not valid.', 401, 'INVALID_TWO_FACTOR_CODE');
      }
      method = 'backup_code';
    } else {
      throw new AppError('That code is not valid. Check your authenticator app and try again.', 401, 'INVALID_TWO_FACTOR_CODE');
    }

    await tokenRepository.revoke({
      jti: payload.jti,
      userId: user.id,
      expiresAt: new Date((payload.exp || Math.floor(Date.now() / 1000) + 300) * 1000),
    });
    await userRepository.touchLastLogin(user.id);
    const session = await createSessionTokens({
      id: user.id,
      email: user.email,
      token_version: user.token_version,
    });
    logger.info(
      { event: 'auth.two_factor_login', userId: user.id, method, jti: session.jti },
      'user completed two-factor login',
    );
    return { token: session.token, refreshToken: session.refreshToken, user: toPublicUser(user) };
  },

  async getTwoFactorStatus(userId) {
    const user = await twoFactorRepository.findSecurityById(userId);
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }
    const enabled = Boolean(user.two_factor_enabled_at && user.two_factor_secret);
    return {
      enabled,
      backupCodesRemaining: enabled ? await twoFactorRepository.countRemainingBackupCodes(userId) : 0,
    };
  },

  async setupTwoFactor(userId, { password }) {
    const user = await twoFactorRepository.findSecurityById(userId);
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }
    if (user.two_factor_enabled_at && user.two_factor_secret) {
      throw new AppError('Two-factor authentication is already turned on.', 409, 'TWO_FACTOR_ALREADY_ENABLED');
    }
    if (!user.password_hash) {
      throw new AppError('Add a password to your account before turning on two-factor authentication.', 400, 'PASSWORD_NOT_SET');
    }
    const matches = await verifyPassword(password, user.password_hash);
    if (!matches) {
      throw new AppError('Current password is incorrect', 400, 'INVALID_CURRENT_PASSWORD');
    }

    const secret = generateSecret();
    await twoFactorRepository.setPendingSecret(userId, encryptSecret(secret));
    logger.info({ event: 'auth.two_factor_setup', userId }, 'two-factor setup started');
    return {
      secret,
      otpauthUri: buildOtpAuthUri({ secret, email: user.email }),
    };
  },

  async enableTwoFactor(userId, { code }) {
    const user = await twoFactorRepository.findSecurityById(userId);
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }
    if (user.two_factor_enabled_at && user.two_factor_secret) {
      throw new AppError('Two-factor authentication is already turned on.', 409, 'TWO_FACTOR_ALREADY_ENABLED');
    }
    if (!user.two_factor_secret) {
      throw new AppError('Start two-factor setup before entering a code.', 400, 'TWO_FACTOR_NOT_SETUP');
    }
    const secret = decryptSecret(user.two_factor_secret);
    if (!secret) {
      throw new AppError('Start two-factor setup again.', 400, 'TWO_FACTOR_NOT_SETUP');
    }
    const step = verifyTotp(secret, code);
    if (step === null) {
      throw new AppError('That code is not valid. Check your authenticator app and try again.', 400, 'INVALID_TWO_FACTOR_CODE');
    }

    await twoFactorRepository.enable(userId, step);
    const backupCodes = generateBackupCodes();
    await twoFactorRepository.replaceBackupCodes(userId, backupCodes.map(hashBackupCode));
    logger.info({ event: 'auth.two_factor_enabled', userId }, 'two-factor authentication enabled');
    return { backupCodes };
  },

  async verifySecondFactorForSensitiveAction(user, code) {
    if (!user.two_factor_enabled_at || !user.two_factor_secret) {
      throw new AppError('Two-factor authentication is not turned on.', 400, 'TWO_FACTOR_NOT_ENABLED');
    }
    const secret = decryptSecret(user.two_factor_secret);
    if (!secret) {
      throw new AppError('Two-factor authentication needs to be set up again.', 400, 'TWO_FACTOR_NOT_SETUP');
    }
    if (verifyTotp(secret, code) !== null) return;
    if (normalizeBackupCode(code).length === 8) {
      const consumed = await twoFactorRepository.consumeBackupCode(user.id, hashBackupCode(code));
      if (consumed) return;
    }
    throw new AppError('That code is not valid. Try the current code from your authenticator app.', 400, 'INVALID_TWO_FACTOR_CODE');
  },

  async disableTwoFactor(userId, { password, code }) {
    const user = await twoFactorRepository.findSecurityById(userId);
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }
    if (!user.password_hash) {
      throw new AppError('Current password is incorrect', 400, 'INVALID_CURRENT_PASSWORD');
    }
    const matches = await verifyPassword(password, user.password_hash);
    if (!matches) {
      throw new AppError('Current password is incorrect', 400, 'INVALID_CURRENT_PASSWORD');
    }
    await this.verifySecondFactorForSensitiveAction(user, code);
    await twoFactorRepository.disable(userId);
    logger.info({ event: 'auth.two_factor_disabled', userId }, 'two-factor authentication disabled');
    return { message: 'Two-factor authentication turned off' };
  },

  async regenerateBackupCodes(userId, { password, code }) {
    const user = await twoFactorRepository.findSecurityById(userId);
    if (!user) {
      throw new AppError('User not found', 404, 'USER_NOT_FOUND');
    }
    if (!user.password_hash) {
      throw new AppError('Current password is incorrect', 400, 'INVALID_CURRENT_PASSWORD');
    }
    const matches = await verifyPassword(password, user.password_hash);
    if (!matches) {
      throw new AppError('Current password is incorrect', 400, 'INVALID_CURRENT_PASSWORD');
    }
    await this.verifySecondFactorForSensitiveAction(user, code);
    const backupCodes = generateBackupCodes();
    await twoFactorRepository.replaceBackupCodes(userId, backupCodes.map(hashBackupCode));
    logger.info({ event: 'auth.two_factor_codes_regenerated', userId }, 'two-factor backup codes regenerated');
    return { backupCodes };
  },

  async sendVerificationEmail(user) {
    const { token, hash } = createResetToken();
    const expiresAt = new Date(Date.now() + env.emailVerificationTtlMinutes * 60_000);

    await emailVerificationTokenRepository.invalidateForUser(user.id);
    await emailVerificationTokenRepository.create({
      userId: user.id,
      tokenHash: hash,
      expiresAt,
    });

    const verifyUrl = `${env.clientUrl.replace(/\/$/, '')}/verify-email?token=${token}`;
    // Tests that do not exercise mail delivery skip the SMTP round-trip; the
    // token row is still created so verification behaviour can be tested.
    if (!env.isTest || env.requireEmailVerification) {
      await mailer.sendVerificationEmail({
        to: user.email,
        verifyUrl,
        expiresInHours: Math.max(1, Math.round(env.emailVerificationTtlMinutes / 60)),
      });
    }
    logger.info({ event: 'auth.verification_sent', userId: user.id }, 'verification email queued');
  },

  /** Always answers the same way, whether or not the address exists. */
  async resendVerification({ email }) {
    const user = await userRepository.findByEmail(email);
    if (user && !user.email_verified_at) {
      await this.sendVerificationEmail(user);
    }
    return { message: 'If that email needs verification, a new link is on its way.' };
  },

  async verifyEmail({ token }) {
    const tokenHash = hashResetToken(token);
    const row = await emailVerificationTokenRepository.findUsableByHash(tokenHash);

    if (!row) {
      throw new AppError(
        'This verification link is invalid or has expired',
        400,
        'INVALID_VERIFICATION_TOKEN',
      );
    }

    await emailVerificationTokenRepository.runInTransaction(async (trx) => {
      const consumed = await emailVerificationTokenRepository.consume(row.id, trx);
      if (!consumed) {
        throw new AppError(
          'This verification link has already been used',
          400,
          'INVALID_VERIFICATION_TOKEN',
        );
      }
      await userRepository.markEmailVerified(row.user_id, trx);
      await emailVerificationTokenRepository.invalidateForUser(row.user_id, trx);
    });

    logger.info({ event: 'auth.email_verified', userId: row.user_id }, 'email verified');
    return { message: 'Email verified. You can log in now.' };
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
