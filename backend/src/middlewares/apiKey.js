import apiKeyService from '../services/apiKeyService.js';
import { AppError } from '../utils/AppError.js';

const buckets = new Map();
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 120;

export function requireApiKey(scope = null) {
  return async function apiKeyMiddleware(req, res, next) {
    try {
      const headerKey = req.headers['x-api-key'];
      const bearer = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      const raw = headerKey || (bearer && bearer.startsWith('msk_') ? bearer : '');
      const identity = await apiKeyService.authenticate(raw);
      if (scope && !identity.scopes.includes(scope)) {
        throw new AppError(`This API key is missing the ${scope} scope`, 403, 'API_KEY_SCOPE_FORBIDDEN');
      }
      const now = Date.now();
      const bucket = buckets.get(identity.keyId);
      if (!bucket || bucket.resetAt <= now) {
        buckets.set(identity.keyId, { count: 1, resetAt: now + WINDOW_MS });
      } else {
        bucket.count += 1;
        if (bucket.count > MAX_REQUESTS) {
          throw new AppError('API rate limit exceeded', 429, 'API_RATE_LIMITED');
        }
      }
      req.apiKey = identity;
      req.user = identity.user;
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export default requireApiKey;
