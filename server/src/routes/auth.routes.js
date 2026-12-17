import { Router } from 'express';
import { createAuthController } from '../controllers/auth.controller.js';
import { createRequireAuth } from '../middleware/auth.middleware.js';
import {
  createRequireCsrf,
  requireJsonContentType,
} from '../middleware/csrf.middleware.js';
import { createAuthRateLimiter } from '../middleware/rateLimit.middleware.js';

/**
 * Creates the /api/auth router.
 */
export function createAuthRouter({ config, authService }) {
  const router = Router();
  const controller = createAuthController({ authService, config });
  const requireAuth = createRequireAuth({ authService });
  const requireCsrf = createRequireCsrf({ config });
  const authRateLimiter = createAuthRateLimiter({ config });

  router.post(
    '/register',
    authRateLimiter,
    requireJsonContentType,
    controller.register
  );
  router.post(
    '/login',
    authRateLimiter,
    requireJsonContentType,
    controller.login
  );
  router.post('/refresh', authRateLimiter, requireCsrf, controller.refresh);
  router.post('/logout', requireCsrf, controller.logout);
  router.get('/me', requireAuth, controller.me);

  return router;
}
