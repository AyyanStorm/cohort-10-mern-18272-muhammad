import tokenRepository from '../repositories/tokenRepository.js';
import userRepository from '../repositories/userRepository.js';
import workspaceService from '../services/workspaceService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { runWithWorkspace } from '../utils/workspaceContext.js';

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

  const userId = Number(payload.sub);
  // A password reset bumps users.token_version; every JWT signed before that
  // carries the old number and dies here, even though the signature is valid.
  const account = await userRepository.findAuthById(userId);
  if (!account || Number(account.token_version) !== Number(payload.ver ?? 0)) {
    throw new AppError('Your session has ended. Please log in again.', 401, 'TOKEN_REVOKED');
  }

  req.user = {
    id: userId,
    email: payload.email,
    jti: payload.jti,
    exp: payload.exp,
  };
  req.token = token;

  // Every authenticated request works inside one workspace. The optional
  // X-Workspace-Id header selects it; otherwise the user's default workspace
  // is used, which keeps existing clients and tests working unchanged.
  const workspace = await workspaceService.resolveActiveWorkspace(
    userId,
    req.headers['x-workspace-id'],
  );
  req.workspaceId = workspace.id;
  req.workspace = workspace;

  runWithWorkspace(workspace.id, () => next());
});

export default authMiddleware;
