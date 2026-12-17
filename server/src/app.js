import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { getDatabaseStatus } from './config/db.js';
import { createAuthService } from './services/auth.service.js';
import { createExtensionPairingService } from './services/extensionPairing.service.js';
import { createJobsService } from './services/jobs.service.js';
import { createContactsService } from './services/contacts.service.js';
import { createHealthRouter } from './routes/health.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createExtensionRouter } from './routes/extension.routes.js';
import { createJobsRouter } from './routes/jobs.routes.js';
import { createContactsRouter } from './routes/contacts.routes.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

function isExtensionOrigin(origin) {
  return (
    typeof origin === 'string' &&
    /^(chrome-extension|extension):\/\/[a-p]{32}$/i.test(origin)
  );
}

/**
 * Creates and configures the ReferralRoute Express application.
 */
export function createApp({
  config = env,
  readDatabaseStatus = getDatabaseStatus,
  authStore,
  extensionStore,
  jobStore,
  contactStore,
} = {}) {
  const app = express();
  const allowedOrigins = new Set(config.corsAllowedOrigins);

  app.use(helmet());
  app.use(
    cors((req, callback) => {
      const origin = req.header('Origin');

      if (!origin) {
        return callback(null, { origin: true, credentials: true });
      }
      if (allowedOrigins.has(origin)) {
        return callback(null, { origin: true, credentials: true });
      }
      // Extension popups authenticate with Bearer tokens, never ambient website cookies
      if (isExtensionOrigin(origin)) {
        return callback(null, { origin: true, credentials: false });
      }

      const corsError = new Error(`Origin not allowed by CORS: ${origin}`);
      corsError.statusCode = 403;
      return callback(corsError);
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  const authService = createAuthService({
    config,
    ...(authStore ? { store: authStore } : {}),
  });
  const extensionPairingService = createExtensionPairingService({
    config,
    ...(extensionStore ? { store: extensionStore } : {}),
  });
  const jobsService = createJobsService({
    ...(jobStore ? { store: jobStore } : {}),
  });
  const contactsService = createContactsService({
    ...(contactStore ? { contactStore } : {}),
    ...(jobStore ? { jobStore } : {}),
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

  app.use(
    '/api/extension',
    createExtensionRouter({
      config,
      authService,
      extensionPairingService,
    })
  );

  app.use(
    '/api/jobs',
    createJobsRouter({
      config,
      authService,
      extensionPairingService,
      jobsService,
      contactsService,
    })
  );

  app.use(
    '/api/contacts',
    createContactsRouter({
      config,
      authService,
      extensionPairingService,
      contactsService,
    })
  );

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
