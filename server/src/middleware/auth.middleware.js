import { ACCESS_COOKIE_NAME } from '../utils/cookies.js';
import { createHttpError } from '../utils/httpError.js';

/**
 * Extracts a Bearer token from the Authorization header if present.
 */
function extractBearerToken(req) {
  const header = req.get('authorization');
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

/**
 * Verifies either an extension Bearer token or a website HTTP-only access cookie.
 * Attaches req.authType ('extension' | 'cookie'), req.userId, req.user, and req.extensionDevice.
 */
export function createRequireAuth({ authService, extensionPairingService }) {
  return async function requireAuth(req, _res, next) {
    try {
      const bearerToken = extractBearerToken(req);

      if (bearerToken !== null) {
        if (!extensionPairingService) {
          throw createHttpError(401, 'Extension authentication is not enabled.');
        }
        const { user, device } =
          await extensionPairingService.verifyExtensionAccessToken(bearerToken);

        req.authType = 'extension';
        req.userId = user.id;
        req.user = user;
        req.extensionDevice = device;
        return next();
      }

      const accessToken = req.cookies?.[ACCESS_COOKIE_NAME];
      const userId = authService.verifyAccessToken(accessToken);
      const user = await authService.getAuthenticatedUser(userId);

      req.authType = 'cookie';
      req.userId = user.id;
      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

/**
 * Restricts an endpoint exclusively to website cookie-authenticated sessions.
 */
export function requireWebsiteSession(req, _res, next) {
  if (req.authType !== 'cookie') {
    return next(
      createHttpError(403, 'This action requires website authentication.')
    );
  }
  return next();
}

/**
 * Restricts an endpoint exclusively to extension Bearer-authenticated sessions.
 */
export function requireExtensionSession(req, _res, next) {
  if (req.authType !== 'extension' || !req.extensionDevice) {
    return next(
      createHttpError(403, 'This action requires extension authentication.')
    );
  }
  return next();
}
