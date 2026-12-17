import { ACCESS_COOKIE_NAME } from '../utils/cookies.js';

/**
 * Verifies the HTTP-only access token cookie and attaches req.userId and req.user.
 * Rejects unauthenticated requests with HTTP 401.
 */
export function createRequireAuth({ authService }) {
  return async function requireAuth(req, _res, next) {
    try {
      const accessToken = req.cookies?.[ACCESS_COOKIE_NAME];
      const userId = authService.verifyAccessToken(accessToken);
      const user = await authService.getAuthenticatedUser(userId);

      req.userId = user.id;
      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
