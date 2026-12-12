import { AppError } from '../utils/AppError.js';

export function validate(schema, source = 'body', options = {}) {
  // Query strings are a public contract: an unknown key (e.g. ?q= instead of
  // ?search=) is a client bug and must fail loudly instead of silently
  // returning unfiltered data. Bodies keep stripping unknown fields so older
  // clients can keep sending extra metadata.
  const defaults =
    source === 'query'
      ? { allowUnknown: false, stripUnknown: false }
      : { allowUnknown: true, stripUnknown: true };
  const { allowUnknown, stripUnknown } = { ...defaults, ...options };

  return function validationMiddleware(req, res, next) {
    const { error, value } = schema.validate(req[source], {
      abortEarly: false,
      allowUnknown,
      stripUnknown,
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
