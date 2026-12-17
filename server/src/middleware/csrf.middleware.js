import crypto from 'node:crypto';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  CSRF_COOKIE_NAME,
} from '../utils/cookies.js';

/**
 * Constant-time string comparison for CSRF tokens.
 */
function tokensMatch(cookieToken, headerToken) {
  if (
    typeof cookieToken !== 'string' ||
    typeof headerToken !== 'string' ||
    !cookieToken ||
    !headerToken
  ) {
    return false;
  }

  const a = Buffer.from(cookieToken, 'utf8');
  const b = Buffer.from(headerToken, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

/**
 * Validates double-submit CSRF cookie vs X-CSRF-Token header for cookie-authenticated requests.
 * Requests authenticated exclusively via explicit Extension Bearer tokens (with no auth cookies)
 * are immune to ambient-cookie CSRF and are exempt from cookie double-submit checks.
 */
export function createRequireCsrf({ config }) {
  const allowedOrigins = new Set(config.corsAllowedOrigins);

  return function requireCsrf(req, _res, next) {
    const origin = req.get('origin');
    const isExtensionOrigin =
      typeof origin === 'string' &&
      /^(chrome-extension|extension):\/\/[a-p]{32}$/i.test(origin);

    if (origin && !allowedOrigins.has(origin) && !isExtensionOrigin) {
      const err = new Error('Origin not allowed.');
      err.statusCode = 403;
      return next(err);
    }

    const hasSessionCookies = Boolean(
      req.cookies?.[ACCESS_COOKIE_NAME] || req.cookies?.[REFRESH_COOKIE_NAME]
    );
    if (req.authType === 'extension' && !hasSessionCookies) {
      return next();
    }

    const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
    const headerToken = req.get('x-csrf-token');

    if (!tokensMatch(cookieToken, headerToken)) {
      const err = new Error('Invalid or missing CSRF token.');
      err.statusCode = 403;
      return next(err);
    }

    return next();
  };
}

/**
 * Requires application/json content-type on state-changing pre-session POST endpoints
 * to prevent cross-site HTML form submission CSRF attacks.
 */
export function requireJsonContentType(req, _res, next) {
  if (!req.is('application/json')) {
    const err = new Error('Content-Type must be application/json.');
    err.statusCode = 415;
    return next(err);
  }
  return next();
}
