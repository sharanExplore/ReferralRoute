export const ACCESS_COOKIE_NAME = 'rr_access_token';
export const REFRESH_COOKIE_NAME = 'rr_refresh_token';
export const CSRF_COOKIE_NAME = 'rr_csrf_token';

function buildBaseCookieOptions(config) {
  return {
    secure: Boolean(config.isProduction),
    sameSite: config.cookieSameSite || 'lax',
  };
}

/**
 * Sets HTTP-only access/refresh cookies and readable double-submit CSRF cookie.
 */
export function setAuthCookies(
  res,
  { accessToken, refreshToken, csrfToken },
  config
) {
  const base = buildBaseCookieOptions(config);

  res.cookie(ACCESS_COOKIE_NAME, accessToken, {
    ...base,
    httpOnly: true,
    path: '/api',
    maxAge: config.accessTokenMaxAgeMs,
  });

  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    ...base,
    httpOnly: true,
    path: '/api/auth',
    maxAge: config.refreshTokenMaxAgeMs,
  });

  res.cookie(CSRF_COOKIE_NAME, csrfToken, {
    ...base,
    httpOnly: false,
    path: '/',
    maxAge: config.refreshTokenMaxAgeMs,
  });
}

/**
 * Clears all authentication and CSRF cookies using matching cookie attributes.
 */
export function clearAuthCookies(res, config) {
  const base = buildBaseCookieOptions(config);

  res.clearCookie(ACCESS_COOKIE_NAME, {
    ...base,
    httpOnly: true,
    path: '/api',
  });

  res.clearCookie(REFRESH_COOKIE_NAME, {
    ...base,
    httpOnly: true,
    path: '/api/auth',
  });

  res.clearCookie(CSRF_COOKIE_NAME, {
    ...base,
    httpOnly: false,
    path: '/',
  });
}
