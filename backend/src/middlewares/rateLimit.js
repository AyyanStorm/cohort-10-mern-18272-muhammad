import rateLimit from 'express-rate-limit';

import env from '../config/env.js';

/**
 * Build an auth rate limiter. The factory exists so tests can run a limiter with
 * a small limit and `skip` turned off; the app itself uses the default instance.
 */
export function createAuthRateLimiter(overrides = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    skip: () => env.isTest,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many attempts, please try again later' },
    },
    ...overrides,
  });
}

// Keys on req.ip, which honours X-Forwarded-For because app.js sets trust proxy.
export const authRateLimiter = createAuthRateLimiter();

export default authRateLimiter;
