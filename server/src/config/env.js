import 'dotenv/config';

const DEFAULT_PORT = 4000;
const DEFAULT_CORS_ORIGINS = ['http://localhost:5173'];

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
 * Loads and validates backend environment configuration.
 */
export function loadEnvConfig(sourceEnv = process.env) {
  const nodeEnv = (sourceEnv.NODE_ENV || 'development').trim();
  const rawPort = sourceEnv.PORT;

  let port = DEFAULT_PORT;
  if (rawPort !== undefined && rawPort !== '') {
    const parsedPort = Number(rawPort);
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      throw new Error(`Invalid PORT configuration: "${rawPort}"`);
    }
    port = parsedPort;
  }

  const mongodbUri =
    typeof sourceEnv.MONGODB_URI === 'string' ? sourceEnv.MONGODB_URI.trim() : '';

  const corsAllowedOrigins = parseCorsAllowedOrigins(
    sourceEnv.CORS_ALLOWED_ORIGINS
  );

  return {
    nodeEnv,
    port,
    mongodbUri,
    corsAllowedOrigins,
  };
}

export const env = loadEnvConfig();
