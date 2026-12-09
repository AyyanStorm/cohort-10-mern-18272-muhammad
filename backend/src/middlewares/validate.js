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

    req[source] = value;
    return next();
  };
}

export default validate;
