import 'dotenv/config';
import crypto from 'node:crypto';

const DEFAULT_PORT = 4000;
const DEFAULT_CORS_ORIGINS = ['http://localhost:5173'];
const DEFAULT_ACCESS_TTL = '15m';
const DEFAULT_REFRESH_TTL_DAYS = 7;
const DEFAULT_COOKIE_SAMESITE = 'lax';
const DEFAULT_BCRYPT_ROUNDS = 12;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_RATE_LIMIT_MAX = 20;
const DEFAULT_PAIRING_CODE_TTL_SECONDS = 300;
const DEFAULT_PAIRING_MAX_ATTEMPTS = 5;
const DEFAULT_EXTENSION_ACCESS_TTL = '15m';
const DEFAULT_EXTENSION_REFRESH_TTL_DAYS = 30;
const DEFAULT_PAIRING_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_PAIRING_RATE_LIMIT_MAX = 10;

const ALLOWED_SAMESITE_VALUES = new Set(['lax', 'strict', 'none']);

/**
 * Parses a comma-separated CORS origin string into an explicit allowlist.
 */
export function parseCorsAllowedOrigins(rawOrigins) {
  if (!rawOrigins || typeof rawOrigins !== 'string') {
    return [...DEFAULT_CORS_ORIGINS];
  }

  const parsed = rawOrigins
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== '*');

  return parsed.length > 0 ? parsed : [...DEFAULT_CORS_ORIGINS];
}

/**
 * Parses a positive integer environment value with fallback and bounds checking.
 */
function parsePositiveInt(
  rawValue,
  fallback,
  label,
  { min = 1, max = Number.MAX_SAFE_INTEGER } = {}
) {
  if (rawValue === undefined || rawValue === '') {
    return fallback;
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Invalid ${label} configuration: "${rawValue}"`);
  }
  return parsed;
}

/**
 * Converts short duration strings like "15m", "1h", "30s" into milliseconds.
 */
export function parseDurationToMs(durationStr, fallbackMs = 15 * 60 * 1000) {
  if (!durationStr || typeof durationStr !== 'string') {
    return fallbackMs;
  }
  const match = durationStr.trim().match(/^(\d+)(s|m|h|d)$/i);
  if (!match) {
    throw new Error(`Invalid duration configuration: "${durationStr}"`);
  }
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multipliers = {
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };
  return value * multipliers[unit];
}

/**
 * Loads and validates backend environment configuration.
 */
export function loadEnvConfig(sourceEnv = process.env) {
  const nodeEnv = (sourceEnv.NODE_ENV || 'development').trim();
  const isProduction = nodeEnv === 'production';

  const port = parsePositiveInt(sourceEnv.PORT, DEFAULT_PORT, 'PORT', {
    min: 1,
    max: 65535,
  });

  const mongodbUri =
    typeof sourceEnv.MONGODB_URI === 'string'
      ? sourceEnv.MONGODB_URI.trim()
      : '';

  const corsAllowedOrigins = parseCorsAllowedOrigins(
    sourceEnv.CORS_ALLOWED_ORIGINS
  );

  const rawJwtSecret =
    typeof sourceEnv.JWT_ACCESS_SECRET === 'string'
      ? sourceEnv.JWT_ACCESS_SECRET.trim()
      : '';

  if (isProduction && rawJwtSecret.length < 32) {
    throw new Error(
      'JWT_ACCESS_SECRET must be set to at least 32 characters in production.'
    );
  }

  // Generate an ephemeral per-process secret in non-production if unset (never hardcode a static secret)
  const jwtAccessSecret =
    rawJwtSecret || crypto.randomBytes(32).toString('hex');

  const rawExtensionSecret =
    typeof sourceEnv.JWT_EXTENSION_SECRET === 'string'
      ? sourceEnv.JWT_EXTENSION_SECRET.trim()
      : '';

  if (isProduction && rawExtensionSecret && rawExtensionSecret.length < 32) {
    throw new Error(
      'JWT_EXTENSION_SECRET must be at least 32 characters when configured.'
    );
  }

  // Domain-separate extension JWT secret from website JWT secret
  const jwtExtensionSecret =
    rawExtensionSecret ||
    crypto
      .createHmac('sha256', jwtAccessSecret)
      .update('referralroute-extension-jwt-domain')
      .digest('hex');

  const accessTokenTtl =
    typeof sourceEnv.ACCESS_TOKEN_TTL === 'string' &&
    sourceEnv.ACCESS_TOKEN_TTL.trim()
      ? sourceEnv.ACCESS_TOKEN_TTL.trim()
      : DEFAULT_ACCESS_TTL;
  const accessTokenMaxAgeMs = parseDurationToMs(accessTokenTtl);

  const refreshTokenTtlDays = parsePositiveInt(
    sourceEnv.REFRESH_TOKEN_TTL_DAYS,
    DEFAULT_REFRESH_TTL_DAYS,
    'REFRESH_TOKEN_TTL_DAYS',
    { min: 1, max: 90 }
  );

  const cookieSameSite = (sourceEnv.COOKIE_SAMESITE || DEFAULT_COOKIE_SAMESITE)
    .trim()
    .toLowerCase();
  if (!ALLOWED_SAMESITE_VALUES.has(cookieSameSite)) {
    throw new Error(
      `Invalid COOKIE_SAMESITE configuration: "${cookieSameSite}"`
    );
  }

  const bcryptRounds = parsePositiveInt(
    sourceEnv.BCRYPT_ROUNDS,
    DEFAULT_BCRYPT_ROUNDS,
    'BCRYPT_ROUNDS',
    { min: 8, max: 15 }
  );

  const authRateLimitWindowMs = parsePositiveInt(
    sourceEnv.AUTH_RATE_LIMIT_WINDOW_MS,
    DEFAULT_RATE_LIMIT_WINDOW_MS,
    'AUTH_RATE_LIMIT_WINDOW_MS',
    { min: 1000 }
  );

  const authRateLimitMax = parsePositiveInt(
    sourceEnv.AUTH_RATE_LIMIT_MAX,
    DEFAULT_RATE_LIMIT_MAX,
    'AUTH_RATE_LIMIT_MAX',
    { min: 1 }
  );

  const pairingCodeTtlSeconds = parsePositiveInt(
    sourceEnv.PAIRING_CODE_TTL_SECONDS,
    DEFAULT_PAIRING_CODE_TTL_SECONDS,
    'PAIRING_CODE_TTL_SECONDS',
    { min: 60, max: 900 }
  );

  const pairingMaxAttempts = parsePositiveInt(
    sourceEnv.PAIRING_MAX_ATTEMPTS,
    DEFAULT_PAIRING_MAX_ATTEMPTS,
    'PAIRING_MAX_ATTEMPTS',
    { min: 1, max: 20 }
  );

  const extensionAccessTokenTtl =
    typeof sourceEnv.EXTENSION_ACCESS_TOKEN_TTL === 'string' &&
    sourceEnv.EXTENSION_ACCESS_TOKEN_TTL.trim()
      ? sourceEnv.EXTENSION_ACCESS_TOKEN_TTL.trim()
      : DEFAULT_EXTENSION_ACCESS_TTL;
  const extensionAccessTokenMaxAgeMs = parseDurationToMs(
    extensionAccessTokenTtl
  );

  const extensionRefreshTokenTtlDays = parsePositiveInt(
    sourceEnv.EXTENSION_REFRESH_TOKEN_TTL_DAYS,
    DEFAULT_EXTENSION_REFRESH_TTL_DAYS,
    'EXTENSION_REFRESH_TOKEN_TTL_DAYS',
    { min: 1, max: 90 }
  );

  const pairingRateLimitWindowMs = parsePositiveInt(
    sourceEnv.PAIRING_RATE_LIMIT_WINDOW_MS,
    DEFAULT_PAIRING_RATE_LIMIT_WINDOW_MS,
    'PAIRING_RATE_LIMIT_WINDOW_MS',
    { min: 1000 }
  );

  const pairingRateLimitMax = parsePositiveInt(
    sourceEnv.PAIRING_RATE_LIMIT_MAX,
    DEFAULT_PAIRING_RATE_LIMIT_MAX,
    'PAIRING_RATE_LIMIT_MAX',
    { min: 1 }
  );

  return {
    nodeEnv,
    isProduction,
    port,
    mongodbUri,
    corsAllowedOrigins,
    jwtAccessSecret,
    jwtExtensionSecret,
    accessTokenTtl,
    accessTokenMaxAgeMs,
    refreshTokenTtlDays,
    refreshTokenMaxAgeMs: refreshTokenTtlDays * 24 * 60 * 60 * 1000,
    cookieSameSite,
    bcryptRounds,
    authRateLimitWindowMs,
    authRateLimitMax,
    pairingCodeTtlSeconds,
    pairingCodeTtlMs: pairingCodeTtlSeconds * 1000,
    pairingMaxAttempts,
    extensionAccessTokenTtl,
    extensionAccessTokenMaxAgeMs,
    extensionRefreshTokenTtlDays,
    extensionRefreshTokenMaxAgeMs:
      extensionRefreshTokenTtlDays * 24 * 60 * 60 * 1000,
    pairingRateLimitWindowMs,
    pairingRateLimitMax,
  };
}

export const env = loadEnvConfig();
