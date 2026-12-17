import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User, toSafeUser } from '../models/User.js';
import { RefreshSession } from '../models/RefreshSession.js';
import { getDatabaseStatus } from '../config/db.js';
import { env } from '../config/env.js';

// Precomputed valid bcrypt hash used to equalize timing when a login email does not exist
const DUMMY_BCRYPT_HASH =
  '$2a$10$CwTycUXWue0Thq9StjUM0uJ8hXJQ6E4d2h0X4rR8b4c9h2e8d7W6S';

function createHttpError(statusCode, message, extra = {}) {
  const err = new Error(message);
  err.statusCode = statusCode;
  Object.assign(err, extra);
  return err;
}

/**
 * Hashes an opaque token using SHA-256 for safe database lookup and storage.
 */
export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

/**
 * Generates an opaque cryptographically random refresh token.
 */
export function generateOpaqueToken(byteLength = 48) {
  return crypto.randomBytes(byteLength).toString('base64url');
}

/**
 * Generates a cryptographically random CSRF double-submit token.
 */
export function generateCsrfToken() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Default Mongoose-backed persistence store for users and refresh sessions.
 */
export function createMongooseAuthStore() {
  function assertDbConnected() {
    if (!getDatabaseStatus().connected) {
      throw createHttpError(503, 'Database service is currently unavailable.');
    }
  }

  return {
    async findUserByEmail(email, { includePassword = false } = {}) {
      assertDbConnected();
      const query = User.findOne({ email });
      if (includePassword) {
        query.select('+passwordHash');
      }
      return query.exec();
    },

    async findUserById(userId) {
      assertDbConnected();
      return User.findById(userId).exec();
    },

    async createUser({ name, email, passwordHash }) {
      assertDbConnected();
      try {
        return await User.create({ name, email, passwordHash });
      } catch (err) {
        if (err?.code === 11000) {
          throw createHttpError(
            409,
            'An account with this email already exists.'
          );
        }
        throw err;
      }
    },

    async createSession(sessionData) {
      assertDbConnected();
      return RefreshSession.create(sessionData);
    },

    async findSessionByTokenHash(tokenHash) {
      assertDbConnected();
      return RefreshSession.findOne({ tokenHash }).exec();
    },

    async markSessionRotated(sessionId, replacedByTokenHash) {
      assertDbConnected();
      return RefreshSession.findOneAndUpdate(
        { _id: sessionId, revokedAt: null },
        {
          $set: {
            revokedAt: new Date(),
            revokedReason: 'rotated',
            replacedByTokenHash,
          },
        },
        { new: true }
      ).exec();
    },

    async revokeSessionByTokenHash(tokenHash, reason = 'logout') {
      assertDbConnected();
      return RefreshSession.findOneAndUpdate(
        { tokenHash, revokedAt: null },
        {
          $set: {
            revokedAt: new Date(),
            revokedReason: reason,
          },
        },
        { new: true }
      ).exec();
    },

    async revokeSessionFamily(familyId, reason = 'reuse_detected') {
      assertDbConnected();
      return RefreshSession.updateMany(
        { familyId, revokedAt: null },
        {
          $set: {
            revokedAt: new Date(),
            revokedReason: reason,
          },
        }
      ).exec();
    },
  };
}

/**
 * Creates the authentication service handling hashing, JWTs, refresh rotation, and session revocation.
 */
export function createAuthService({
  config = env,
  store = createMongooseAuthStore(),
} = {}) {
  function signAccessToken(userId) {
    return jwt.sign(
      {
        sub: String(userId),
        type: 'access',
      },
      config.jwtAccessSecret,
      {
        algorithm: 'HS256',
        expiresIn: config.accessTokenTtl,
      }
    );
  }

  function verifyAccessToken(token) {
    if (!token || typeof token !== 'string') {
      throw createHttpError(401, 'Authentication required.');
    }
    try {
      const payload = jwt.verify(token, config.jwtAccessSecret, {
        algorithms: ['HS256'],
      });
      if (!payload || payload.type !== 'access' || !payload.sub) {
        throw createHttpError(401, 'Invalid authentication token.');
      }
      return String(payload.sub);
    } catch (err) {
      if (err?.statusCode === 401) throw err;
      throw createHttpError(401, 'Invalid or expired session.');
    }
  }

  async function issueSessionBundle(user, { familyId, userAgent = '', ipAddress = '' } = {}) {
    const safeUser = toSafeUser(user);
    const activeFamilyId = familyId || crypto.randomUUID();
    const rawRefreshToken = generateOpaqueToken();
    const refreshTokenHash = hashToken(rawRefreshToken);
    const expiresAt = new Date(Date.now() + config.refreshTokenMaxAgeMs);

    await store.createSession({
      userId: safeUser.id,
      tokenHash: refreshTokenHash,
      familyId: activeFamilyId,
      expiresAt,
      userAgent: String(userAgent || '').slice(0, 512),
      ipAddress: String(ipAddress || '').slice(0, 64),
    });

    const accessToken = signAccessToken(safeUser.id);
    const csrfToken = generateCsrfToken();

    return {
      user: safeUser,
      accessToken,
      refreshToken: rawRefreshToken,
      csrfToken,
    };
  }

  async function registerUser({ name, email, password, userAgent, ipAddress }) {
    const existing = await store.findUserByEmail(email);
    if (existing) {
      throw createHttpError(409, 'An account with this email already exists.');
    }

    const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
    const user = await store.createUser({
      name,
      email,
      passwordHash,
    });

    return issueSessionBundle(user, { userAgent, ipAddress });
  }

  async function loginUser({ email, password, userAgent, ipAddress }) {
    const user = await store.findUserByEmail(email, { includePassword: true });

    if (!user || !user.passwordHash) {
      await bcrypt.compare(password, DUMMY_BCRYPT_HASH);
      throw createHttpError(401, 'Invalid email or password.');
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);
    if (!passwordMatches) {
      throw createHttpError(401, 'Invalid email or password.');
    }

    return issueSessionBundle(user, { userAgent, ipAddress });
  }

  async function refreshUserSession({ refreshToken, userAgent, ipAddress }) {
    if (!refreshToken || typeof refreshToken !== 'string') {
      throw createHttpError(401, 'Refresh token is required.', {
        clearCookies: true,
      });
    }

    const tokenHash = hashToken(refreshToken);
    const session = await store.findSessionByTokenHash(tokenHash);

    if (!session) {
      throw createHttpError(401, 'Invalid or expired session.', {
        clearCookies: true,
      });
    }

    // Reuse detection: a previously rotated or revoked token was presented again
    if (session.revokedAt) {
      await store.revokeSessionFamily(session.familyId, 'reuse_detected');
      throw createHttpError(401, 'Session has been revoked. Please log in again.', {
        clearCookies: true,
      });
    }

    if (new Date(session.expiresAt) <= new Date()) {
      await store.revokeSessionByTokenHash(tokenHash, 'expired');
      throw createHttpError(401, 'Session has expired. Please log in again.', {
        clearCookies: true,
      });
    }

    const user = await store.findUserById(session.userId);
    if (!user) {
      await store.revokeSessionFamily(session.familyId, 'revoked');
      throw createHttpError(401, 'Account not found.', {
        clearCookies: true,
      });
    }

    const nextRawRefreshToken = generateOpaqueToken();
    const nextRefreshTokenHash = hashToken(nextRawRefreshToken);
    const rotated = await store.markSessionRotated(
      session._id || session.id,
      nextRefreshTokenHash
    );

    // Concurrent reuse race condition guard
    if (!rotated) {
      await store.revokeSessionFamily(session.familyId, 'reuse_detected');
      throw createHttpError(401, 'Session has been revoked. Please log in again.', {
        clearCookies: true,
      });
    }

    const expiresAt = new Date(Date.now() + config.refreshTokenMaxAgeMs);
    await store.createSession({
      userId: String(user._id || user.id),
      tokenHash: nextRefreshTokenHash,
      familyId: session.familyId,
      expiresAt,
      userAgent: String(userAgent || '').slice(0, 512),
      ipAddress: String(ipAddress || '').slice(0, 64),
    });

    return {
      user: toSafeUser(user),
      accessToken: signAccessToken(user._id || user.id),
      refreshToken: nextRawRefreshToken,
      csrfToken: generateCsrfToken(),
    };
  }

  async function logoutSession({ refreshToken }) {
    if (!refreshToken || typeof refreshToken !== 'string') {
      return;
    }

    const tokenHash = hashToken(refreshToken);
    const session = await store.findSessionByTokenHash(tokenHash);
    if (!session) {
      return;
    }

    await store.revokeSessionFamily(session.familyId, 'logout');
  }

  async function getAuthenticatedUser(userId) {
    const user = await store.findUserById(userId);
    if (!user) {
      throw createHttpError(401, 'Authentication required.');
    }
    return toSafeUser(user);
  }

  return {
    registerUser,
    loginUser,
    refreshUserSession,
    logoutSession,
    getAuthenticatedUser,
    verifyAccessToken,
  };
}
