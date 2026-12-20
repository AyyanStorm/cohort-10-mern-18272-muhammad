import authMiddleware from './auth.js';
import captureService from '../services/captureService.js';
import workspaceService from '../services/workspaceService.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { runWithWorkspace } from '../utils/workspaceContext.js';

export const captureAuthMiddleware = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (token && token.startsWith('ms_cap_')) {
    const auth = await captureService.authenticate(token);
    if (!auth) throw new AppError('Invalid or revoked capture token', 401, 'INVALID_CAPTURE_TOKEN');
    req.captureToken = auth;
    req.user = { id: auth.userId };
    const workspace = auth.workspaceId
      ? { id: auth.workspaceId }
      : await workspaceService.resolveActiveWorkspace(auth.userId);
    req.workspaceId = workspace.id;
    req.workspace = workspace;
    runWithWorkspace(workspace.id, () => next());
    return;
  }
  return authMiddleware(req, res, next);
});

export const jwtOnlyMiddleware = asyncHandler(async (req, res, next) => {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (token?.startsWith('ms_cap_')) throw new AppError('Use your login session to manage capture tokens', 403, 'CAPTURE_TOKEN_FORBIDDEN');
  return authMiddleware(req, res, next);
});

export default captureAuthMiddleware;
