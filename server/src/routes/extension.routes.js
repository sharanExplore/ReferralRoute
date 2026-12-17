import { Router } from 'express';
import { createExtensionController } from '../controllers/extension.controller.js';
import {
  createRequireAuth,
  requireWebsiteSession,
  requireExtensionSession,
} from '../middleware/auth.middleware.js';
import {
  createRequireCsrf,
  requireJsonContentType,
} from '../middleware/csrf.middleware.js';
import {
  createAuthRateLimiter,
  createPairingRateLimiter,
} from '../middleware/rateLimit.middleware.js';

/**
 * Creates the /api/extension router for pairing codes, token exchange/rotation, and device management.
 */
export function createExtensionRouter({
  config,
  authService,
  extensionPairingService,
}) {
  const router = Router();
  const controller = createExtensionController({ extensionPairingService });
  const requireAuth = createRequireAuth({
    authService,
    extensionPairingService,
  });
  const requireCsrf = createRequireCsrf({ config });
  const authRateLimiter = createAuthRateLimiter({ config });
  const pairingRateLimiter = createPairingRateLimiter({ config });

  // Website-only routes (authenticated via website HTTP-only cookie + CSRF)
  router.post(
    '/pairing',
    requireAuth,
    requireWebsiteSession,
    requireCsrf,
    authRateLimiter,
    controller.createPairing
  );
  router.get(
    '/devices',
    requireAuth,
    requireWebsiteSession,
    controller.listDevices
  );
  router.delete(
    '/devices/:id',
    requireAuth,
    requireWebsiteSession,
    requireCsrf,
    controller.revokeDevice
  );

  // Extension code exchange & token rotation routes (brute-force rate limited)
  router.post(
    '/pair',
    pairingRateLimiter,
    requireJsonContentType,
    controller.exchangePairing
  );
  router.post(
    '/refresh',
    pairingRateLimiter,
    requireJsonContentType,
    controller.refreshExtension
  );

  // Extension-authenticated routes (Bearer token verified against active ExtensionDevice)
  router.get(
    '/status',
    requireAuth,
    requireExtensionSession,
    controller.getStatus
  );
  router.post(
    '/disconnect',
    requireAuth,
    requireExtensionSession,
    controller.disconnectSelf
  );

  return router;
}
