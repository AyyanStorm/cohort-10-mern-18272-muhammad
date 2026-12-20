import rateLimit, { ipKeyGenerator, MemoryStore } from 'express-rate-limit';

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

/**
 * Write-path limiter: keyed by the authenticated user so two people on the same
 * network do not spend each other's budget, falling back to the client IP for
 * unauthenticated callers.
 *
 * It is deliberately NOT skipped in tests — the limit is part of the behaviour
 * under test, and each test user gets its own bucket.
 */
export function createWriteLimiter(overrides = {}) {
  // express-rate-limit 8 does not expose the limiter's store, so keep our own
  // reference: the test helper clears the buckets after TRUNCATE resets user ids
  // (otherwise one suite's writes would spend the next suite's budget).
  const store = new MemoryStore();
  const limiter = rateLimit({
    windowMs: 60 * 1000,
    limit: env.noteWriteRateLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store,
    keyGenerator: (req) =>
      req.user?.id ? `user:${req.user.id}` : `ip:${ipKeyGenerator(req.ip)}`,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many changes in a minute, please slow down' },
    },
    ...overrides,
  });

  limiter.resetStore = () => store.resetAll();
  return limiter;
}

export const writeLimiter = createWriteLimiter();

// Admin routes are more sensitive: a tighter per-user budget than normal writes.
export function createAdminRateLimiter(overrides = {}) {
  const store = new MemoryStore();
  const limiter = rateLimit({
    windowMs: 60 * 1000,
    limit: env.adminRateLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store,
    keyGenerator: (req) => req.user?.id ? `user:${req.user.id}` : `ip:${ipKeyGenerator(req.ip)}`,
    message: {
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many admin requests, please slow down' },
    },
    ...overrides,
  });
  limiter.resetStore = () => store.resetAll();
  return limiter;
}

export const adminRateLimiter = createAdminRateLimiter();

export function createPublicReportLimiter(overrides = {}) {
  const store = new MemoryStore();
  const limiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    store,
    message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many reports from this address, please try again later' } },
    ...overrides,
  });
  limiter.resetStore = () => store.resetAll();
  return limiter;
}

export const publicReportLimiter = createPublicReportLimiter();

export default authRateLimiter;
