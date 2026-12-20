import { hasPermission, hasRoleAtLeast, ROLE_LEVEL } from '../config/permissions.js';
import auditService from '../services/auditService.js';
import { AppError } from '../utils/AppError.js';

export function requireAuth(req, res, next) {
  if (!req.user?.id || !req.user?.role) {
    return next(new AppError('Authentication required', 401, 'UNAUTHENTICATED'));
  }
  return next();
}

export function requireRole(minRole) {
  if (!(minRole in ROLE_LEVEL)) throw new Error(`Unknown role requirement: ${minRole}`);
  return (req, res, next) => {
    if (!req.user?.id) return next(new AppError('Authentication required', 401, 'UNAUTHENTICATED'));
    if (!hasRoleAtLeast(req.user.role, minRole)) {
      auditService.log({
        action: 'access_denied',
        targetType: 'route',
        targetId: `${req.method} ${req.originalUrl}`,
        metadata: { requiredRole: minRole },
      }, { req }).finally(() => {});
      return next(new AppError('You do not have permission to access this resource', 403, 'FORBIDDEN'));
    }
    return next();
  };
}

export function requirePermission(permission) {
  if (!permission) throw new Error('A permission is required');
  return (req, res, next) => {
    if (!req.user?.id) return next(new AppError('Authentication required', 401, 'UNAUTHENTICATED'));
    if (!hasPermission(req.user.role, permission)) {
      auditService.log({
        action: 'access_denied',
        targetType: 'route',
        targetId: `${req.method} ${req.originalUrl}`,
        metadata: { requiredPermission: permission, actorRole: req.user.role },
      }, { req }).finally(() => {});
      return next(new AppError('You do not have permission to perform this action', 403, 'FORBIDDEN'));
    }
    return next();
  };
}

export default { requireAuth, requireRole, requirePermission };
