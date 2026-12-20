import { getAuthAccount } from './authCache.js';
import { hasRoleAtLeast } from '../config/permissions.js';
import settingsService from '../services/settingsService.js';
import { AppError } from '../utils/AppError.js';
import { verifyAccessToken } from '../utils/jwt.js';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const EXEMPT_PREFIXES = ['/api/auth/login', '/api/auth/logout', '/api/auth/forgot-password', '/api/auth/reset-password'];

export async function maintenanceMiddleware(req, res, next) {
  try {
    if (!WRITE_METHODS.has(req.method)) return next();
    if (!req.path.startsWith('/api/')) return next();
    if (EXEMPT_PREFIXES.some((prefix) => req.path.startsWith(prefix))) return next();
    const maintenance = await settingsService.isMaintenanceMode();
    if (!maintenance) return next();
    const header = req.headers.authorization || '';
    const [scheme, headerToken] = header.split(' ');
    const token = req.cookies?.token || (scheme === 'Bearer' ? headerToken : null);
    if (token) {
      try {
        const payload = verifyAccessToken(token);
        const account = await getAuthAccount(Number(payload.sub));
        if (account && !account.deleted_at && hasRoleAtLeast(account.role, 'moderator')) return next();
      } catch { /* treat as anonymous */ }
    }
    return next(new AppError('MemoSpace is under maintenance. Please try again shortly.', 503, 'MAINTENANCE_MODE'));
  } catch (error) {
    return next(error);
  }
}

export default maintenanceMiddleware;
