import { rateLimit } from 'express-rate-limit';

/**
 * Creates rate-limiting middleware for authentication endpoints (login, register, refresh).
 */
export function createAuthRateLimiter({ config }) {
  return rateLimit({
    windowMs: config.authRateLimitWindowMs,
    limit: config.authRateLimitMax,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler(_req, res) {
      return res.status(429).json({
        success: false,
        error: {
          statusCode: 429,
          message: 'Too many authentication attempts. Please try again later.',
        },
      });
    },
  });
}
