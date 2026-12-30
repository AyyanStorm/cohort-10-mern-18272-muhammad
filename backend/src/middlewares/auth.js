import { getAuthAccount } from './authCache.js';
import sessionRepository from '../repositories/sessionRepository.js';
import tokenRepository from '../repositories/tokenRepository.js';
import workspaceService from '../services/workspaceService.js';
import { isSuspensionActive } from '../services/accessControl.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { setAuthCookie } from '../utils/authCookie.js';
import { signAccessToken, verifyAccessToken } from '../utils/jwt.js';
import { shouldRenewSession } from '../utils/sessionPolicy.js';
import { runWithWorkspace } from '../utils/workspaceContext.js';

export const authMiddleware = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, headerToken] = header.split(' ');
  const cookieToken = req.cookies?.token || null;
  const token = cookieToken || (scheme === 'Bearer' ? headerToken : null);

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

  const userId = Number(payload.sub);
  // Role and status come from the database (30s cache, invalidated on change),
  // never from the JWT claims, so demotions and suspensions take effect at once.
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

  req.user = {
    id: userId,
    name: account.name,
    email: account.email,
    role: account.role,
    status: account.status,
    jti: payload.jti,
    exp: payload.exp,
  };
  req.token = token;

  // Slide a long-lived cookie session forward once half its lifetime has
  // passed. Only rotate cookies: bearer clients have no cookie jar to receive
  // the replacement and would be left holding a revoked token.
  if (cookieToken && payload.jti && shouldRenewSession(payload)) {
    try {
      const signed = signAccessToken(account);
      const rotated = await sessionRepository.rotate({
        userId,
        oldJti: payload.jti,
        oldExpiresAt: new Date(payload.exp * 1000),
        newJti: signed.jti,
        newExpiresAt: signed.expiresAt,
      });
      if (rotated) {
        setAuthCookie(res, signed.token);
        req.token = signed.token;
        req.user.jti = signed.jti;
        req.user.exp = Math.floor(signed.expiresAt.getTime() / 1000);
      }
    } catch {
      // Opportunistic renewal must never fail the current valid request.
    }
  }

  const workspace = await workspaceService.resolveActiveWorkspace(
    userId,
    req.headers['x-workspace-id'],
  );
  req.workspaceId = workspace.id;
  req.workspace = workspace;

  runWithWorkspace(workspace.id, () => next());
});

export default authMiddleware;
