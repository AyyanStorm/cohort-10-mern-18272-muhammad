import env from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

export function notFound(req, res, next) {
  next(new AppError(`Route ${req.method} ${req.originalUrl} not found`, 404, 'NOT_FOUND'));
}

export function errorHandler(error, req, res, next) {
  const isAppError = error instanceof AppError;
  const statusCode = isAppError ? error.statusCode : 500;
  const code = isAppError ? error.code : 'INTERNAL_ERROR';

  const logContext = {
    err: error,
    reqId: req.id,
    method: req.method,
    path: req.originalUrl,
    statusCode,
  };

  if (statusCode >= 500) {
    logger.error(logContext, 'request failed');
  } else {
    logger.warn(logContext, 'request rejected');
  }

  const exposeMessage = !env.isProduction || statusCode < 500;
  const payload = {
    success: false,
    error: {
      code,
      message: exposeMessage ? error.message : 'Internal server error',
    },
  };

  if (!env.isProduction && statusCode >= 500 && error.stack) {
    payload.error.stack = error.stack;
  }

  res.status(statusCode).json(payload);
}

export default errorHandler;
