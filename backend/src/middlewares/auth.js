import tokenRepository from '../repositories/tokenRepository.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyAccessToken } from '../utils/jwt.js';

export const authMiddleware = asyncHandler(async (req, res, next) => {
  // Cookie first (the browser attaches it automatically), header second so
  // existing API clients and the integration tests keep working until the
  // frontend migration is confirmed.
  const header = req.headers.authorization || '';
  const [scheme, headerToken] = header.split(' ');
  const token = req.cookies?.token || (scheme === 'Bearer' ? headerToken : null);

  if (!token) {
    throw new AppError('Authentication required', 401, 'UNAUTHENTICATED');
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new AppError('Invalid or expired token', 401, 'INVALID_TOKEN');
  }

  if (await tokenRepository.isRevoked(payload.jti)) {
    throw new AppError('Token has been revoked', 401, 'TOKEN_REVOKED');
  }

  req.user = {
    id: Number(payload.sub),
    email: payload.email,
    jti: payload.jti,
    exp: payload.exp,
  };
  req.token = token;

  next();
});

export default authMiddleware;
