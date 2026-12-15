import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { createApp } from './app.js';

async function startServer() {
  const app = createApp({ config: env });

  const server = app.listen(env.port, () => {
    console.log(
      `[ReferralRoute Server] Listening on http://localhost:${env.port} (${env.nodeEnv})`
    );
  });

  // Attempt MongoDB connection without blocking server startup if DB is temporarily unavailable
  const dbResult = await connectDatabase(env.mongodbUri);
  if (dbResult.connected) {
    console.log('[ReferralRoute Server] MongoDB connected.');
  } else {
    console.warn(
      `[ReferralRoute Server] Running in degraded DB mode (${dbResult.status}): ${dbResult.error}`
    );
  }

  const shutdown = async (signal) => {
    console.log(`[ReferralRoute Server] Received ${signal}, shutting down...`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer().catch((err) => {
  console.error('[ReferralRoute Server] Fatal startup error:', err);
  process.exit(1);
});
