import { AppError } from '../utils/AppError.js';

export function validate(schema, source = 'body') {
  return function validationMiddleware(req, res, next) {
    const { error, value } = schema.validate(req[source], {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const message = error.details.map((detail) => detail.message).join('; ');
      return next(new AppError(message, 400, 'VALIDATION_ERROR'));
    }

    // Express 5 exposes req.query as a read-only getter, so validated query
    // values are passed along as req.validatedQuery.
    if (source === 'query') {
      req.validatedQuery = value;
    } else {
      req[source] = value;
    }
    return next();
  };
}

export function validateIdParam(req, res, next) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return next(new AppError('Invalid note id', 400, 'INVALID_ID'));
  }
  return next();
}

export default validate;
