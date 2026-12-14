import { logger } from '../config/logger.js';
import tokenRepository from '../repositories/tokenRepository.js';
import userRepository from '../repositories/userRepository.js';
import { AppError } from '../utils/AppError.js';
import { signAccessToken } from '../utils/jwt.js';
import { hashPassword, verifyPassword } from '../utils/password.js';

function toPublicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    created_at: user.created_at,
  };
}

export const authService = {
  async signup({ name, email, password }) {
    const existing = await userRepository.findByEmail(email);
    if (existing) {
      throw new AppError('Email is already registered', 409, 'EMAIL_IN_USE');
    }

    const passwordHash = await hashPassword(password);
    const user = await userRepository.create({ name, email, passwordHash });

    // Signing up logs the user in: the same token/cookie flow as login, so the
    // client never has to send a second request with the password it just typed.
    const { token, jti } = signAccessToken(user);
    logger.info({ event: 'auth.signup', userId: user.id, jti }, 'user signed up');
    return { user: toPublicUser(user), token };
  },

  async login({ email, password }) {
    const user = await userRepository.findByEmail(email);
    const passwordMatches = user ? await verifyPassword(password, user.password_hash) : false;

    if (!user || !passwordMatches) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const { token, jti } = signAccessToken(user);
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

    logger.info({ event: 'auth.logout', userId, jti }, 'user logged out');
  },
};

export default authService;
