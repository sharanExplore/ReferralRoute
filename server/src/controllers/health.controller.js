import { env } from '../config/env.js';
import { getDatabaseStatus } from '../config/db.js';

/**
 * Builds the GET /api/health route handler using injectable status providers for testability.
 */
export function createHealthController({
  config = env,
  readDatabaseStatus = getDatabaseStatus,
} = {}) {
  return function getHealth(_req, res) {
    const db = readDatabaseStatus();
    const isConfigured = Boolean(config.mongodbUri);

    return res.status(200).json({
      success: true,
      status: db.connected ? 'ok' : 'degraded',
      service: 'referralroute-server',
      environment: config.nodeEnv,
      uptimeSeconds: Number(process.uptime().toFixed(2)),
      timestamp: new Date().toISOString(),
      database: {
        connected: Boolean(db.connected),
        status: isConfigured ? db.status : 'not_configured',
        configured: isConfigured,
      },
    });
  };
}
