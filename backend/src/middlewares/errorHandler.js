import multer from 'multer';

import env from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

export function notFound(req, res, next) {
  next(new AppError(`Route ${req.method} ${req.originalUrl} not found`, 404, 'NOT_FOUND'));
}

export function errorHandler(error, req, res, next) {
  const isAppError = error instanceof AppError;
  const isMulterError = error instanceof multer.MulterError;
  let statusCode = isAppError ? error.statusCode : 500;
  let code = isAppError ? error.code : 'INTERNAL_ERROR';
  let message = error.message;

  if (isMulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      statusCode = 413;
      code = 'FILE_TOO_LARGE';
      message = 'That image is too large; the limit is 5 MB';
    } else {
      statusCode = 400;
      code = 'UPLOAD_ERROR';
      message = error.message || 'Invalid upload';
    }
  }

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

  const exposeMessage = !env.isProduction || statusCode < 500 || error?.expose === true;
  const payload = {
    success: false,
    error: {
      code,
      message: exposeMessage ? message : 'Internal server error',
    },
  };

  if (isAppError && error.details) {
    payload.error.details = error.details;
  }

  if (!env.isProduction && statusCode >= 500 && error.stack) {
    payload.error.stack = error.stack;
  }

  res.status(statusCode).json(payload);
}

export default errorHandler;
