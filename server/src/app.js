import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { getDatabaseStatus } from './config/db.js';
import { createAuthService } from './services/auth.service.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

/**
 * Creates and configures the ReferralRoute Express application.
 */
export function createApp({
  config = env,
  readDatabaseStatus = getDatabaseStatus,
  authStore,
} = {}) {
  const app = express();
  const allowedOrigins = new Set(config.corsAllowedOrigins);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Allow non-browser / same-origin requests without an Origin header
        if (!origin) {
          return callback(null, true);
        }
        if (allowedOrigins.has(origin)) {
          return callback(null, true);
        }
        const corsError = new Error(`Origin not allowed by CORS: ${origin}`);
        corsError.statusCode = 403;
        return callback(corsError);
      },
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  const authService = createAuthService({
    config,
    ...(authStore ? { store: authStore } : {}),
  });

  app.use(
    '/api/health',
    createHealthRouter({
      config,
      readDatabaseStatus,
    })
  );

  app.use(
    '/api/auth',
    createAuthRouter({
      config,
      authService,
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
