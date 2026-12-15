import mongoose from 'mongoose';

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

/**
 * Returns the current Mongoose database connection status.
 */
export function getDatabaseStatus(connection = mongoose.connection) {
  const readyState =
    typeof connection?.readyState === 'number' ? connection.readyState : 0;
  return {
    connected: readyState === 1,
    status: READY_STATE_LABELS[readyState] || 'unknown',
    readyState,
  };
}

/**
 * Attempts to connect to MongoDB without throwing if the database is temporarily unavailable.
 */
export async function connectDatabase(mongodbUri, options = {}) {
  if (!mongodbUri || typeof mongodbUri !== 'string' || !mongodbUri.trim()) {
    return {
      connected: false,
      status: 'not_configured',
      error: 'MONGODB_URI is not set.',
    };
  }

  try {
    await mongoose.connect(mongodbUri.trim(), {
      serverSelectionTimeoutMS: 5000,
      ...options,
    });
    const current = getDatabaseStatus();
    return {
      connected: current.connected,
      status: current.status,
    };
  } catch (err) {
    const current = getDatabaseStatus();
    return {
      connected: false,
      status: current.status,
      error: err?.message || 'Failed to connect to MongoDB.',
    };
  }
}

/**
 * Gracefully closes the active MongoDB connection if open.
 */
export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
  }
}
