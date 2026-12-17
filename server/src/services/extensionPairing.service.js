import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { User, toSafeUser } from '../models/User.js';
import { PairingCode } from '../models/PairingCode.js';
import {
  ExtensionDevice,
  toSafeExtensionDevice,
} from '../models/ExtensionDevice.js';
import { getDatabaseStatus } from '../config/db.js';
import { env } from '../config/env.js';
import { hashToken, generateOpaqueToken } from './auth.service.js';
import { normalizePairingCode } from '../validators/extension.validator.js';
import { createHttpError } from '../utils/httpError.js';

const PAIRING_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const PAIRING_CODE_LENGTH = 12;

/**
 * Generates a high-entropy, human-readable single-use pairing code (XXXX-XXXX-XXXX).
 */
export function generatePairingCode() {
  let raw = '';
  for (let i = 0; i < PAIRING_CODE_LENGTH; i++) {
    raw += PAIRING_CODE_ALPHABET[crypto.randomInt(0, PAIRING_CODE_ALPHABET.length)];
  }
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

/**
 * Default Mongoose-backed persistence store for pairing codes and connected extension devices.
 */
export function createMongooseExtensionStore() {
  function assertDbConnected() {
    if (!getDatabaseStatus().connected) {
      throw createHttpError(503, 'Database service is currently unavailable.');
    }
  }

  return {
    async findUserById(userId) {
      assertDbConnected();
      return User.findById(userId).exec();
    },

    async revokePendingPairingCodesForUser(userId) {
      assertDbConnected();
      return PairingCode.updateMany(
        { userId, usedAt: null, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      ).exec();
    },

    async createPairingCode(data) {
      assertDbConnected();
      return PairingCode.create(data);
    },

    async consumePairingCode(codeHash, deviceId, now = new Date()) {
      assertDbConnected();
      return PairingCode.findOneAndUpdate(
        {
          codeHash,
          usedAt: null,
          revokedAt: null,
          expiresAt: { $gt: now },
        },
        {
          $set: {
            usedAt: now,
            usedByDeviceId: deviceId,
          },
        },
        { new: true }
      ).exec();
    },

    async revokeActiveDevicesByDeviceId(userId, deviceId, reason = 're_paired') {
      assertDbConnected();
      return ExtensionDevice.updateMany(
        { userId, deviceId, revokedAt: null },
        {
          $set: {
            revokedAt: new Date(),
            revokedReason: reason,
          },
        }
      ).exec();
    },

    async createExtensionDevice(data) {
      assertDbConnected();
      return ExtensionDevice.create(data);
    },

    async findDeviceByTokenHash(tokenHash) {
      assertDbConnected();
      return ExtensionDevice.findOne({ tokenHash }).exec();
    },

    async findActiveDeviceById(deviceRecordId) {
      assertDbConnected();
      return ExtensionDevice.findOne({
        _id: deviceRecordId,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      }).exec();
    },

    async markDeviceTokenRotated(deviceRecordId, replacedByTokenHash) {
      assertDbConnected();
      return ExtensionDevice.findOneAndUpdate(
        { _id: deviceRecordId, revokedAt: null },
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

    async touchDeviceLastUsed(deviceRecordId) {
      assertDbConnected();
      return ExtensionDevice.updateOne(
        { _id: deviceRecordId, revokedAt: null },
        { $set: { lastUsedAt: new Date() } }
      ).exec();
    },

    async listActiveDevicesForUser(userId) {
      assertDbConnected();
      return ExtensionDevice.find({
        userId,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      })
        .sort({ pairedAt: -1 })
        .exec();
    },

    async findDeviceByIdForUser(userId, deviceRecordId) {
      assertDbConnected();
      return ExtensionDevice.findOne({
        _id: deviceRecordId,
        userId,
        revokedAt: null,
      }).exec();
    },

    async revokeDeviceFamily(familyId, reason = 'revoked_by_user') {
      assertDbConnected();
      return ExtensionDevice.updateMany(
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
 * Creates the extension pairing & device authorization service.
 */
export function createExtensionPairingService({
  config = env,
  store = createMongooseExtensionStore(),
} = {}) {
  function signExtensionAccessToken({ userId, deviceRecordId, deviceId }) {
    return jwt.sign(
      {
        sub: String(userId),
        type: 'extension',
        deviceRecordId: String(deviceRecordId),
        deviceId: String(deviceId),
      },
      config.jwtExtensionSecret,
      {
        algorithm: 'HS256',
        expiresIn: config.extensionAccessTokenTtl,
      }
    );
  }

  async function issueExtensionCredentialBundle({
    user,
    deviceId,
    deviceName,
    familyId,
    pairedAt,
    userAgent = '',
  }) {
    const safeUser = toSafeUser(user);
    const activeFamilyId = familyId || crypto.randomUUID();
    const rawRefreshToken = generateOpaqueToken();
    const tokenHash = hashToken(rawRefreshToken);
    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + config.extensionRefreshTokenMaxAgeMs
    );

    const device = await store.createExtensionDevice({
      userId: safeUser.id,
      deviceId,
      deviceName,
      tokenHash,
      familyId: activeFamilyId,
      pairedAt: pairedAt || now,
      lastUsedAt: now,
      expiresAt,
      userAgent: String(userAgent || '').slice(0, 512),
    });

    const accessToken = signExtensionAccessToken({
      userId: safeUser.id,
      deviceRecordId: device._id || device.id,
      deviceId,
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresInMs: config.extensionAccessTokenMaxAgeMs,
      user: safeUser,
      device: toSafeExtensionDevice(device),
    };
  }

  async function createPairingAuthorization(userId, { deviceName = '' } = {}) {
    await store.revokePendingPairingCodesForUser(userId);

    const rawCode = generatePairingCode();
    const codeHash = hashToken(normalizePairingCode(rawCode));
    const expiresAt = new Date(Date.now() + config.pairingCodeTtlMs);

    await store.createPairingCode({
      userId,
      codeHash,
      deviceName,
      expiresAt,
    });

    return {
      pairingCode: rawCode,
      expiresAt: expiresAt.toISOString(),
      expiresInSeconds: config.pairingCodeTtlSeconds,
    };
  }

  async function exchangePairingCode({
    pairingCode,
    deviceId,
    deviceName,
    userAgent = '',
  }) {
    const normalized = normalizePairingCode(pairingCode);
    const codeHash = hashToken(normalized);
    const consumed = await store.consumePairingCode(
      codeHash,
      deviceId,
      new Date()
    );

    if (!consumed) {
      throw createHttpError(401, 'Invalid or expired pairing code.');
    }

    const user = await store.findUserById(consumed.userId);
    if (!user) {
      throw createHttpError(401, 'Invalid or expired pairing code.');
    }

    // Replace any existing active credential for this exact browser/deviceId
    await store.revokeActiveDevicesByDeviceId(
      String(user._id || user.id),
      deviceId,
      're_paired'
    );

    const resolvedName =
      deviceName && deviceName !== 'Chrome Extension'
        ? deviceName
        : consumed.deviceName || deviceName || 'Chrome Extension';

    return issueExtensionCredentialBundle({
      user,
      deviceId,
      deviceName: resolvedName,
      userAgent,
    });
  }

  async function refreshExtensionSession({
    refreshToken,
    deviceId,
    userAgent = '',
  }) {
    const tokenHash = hashToken(refreshToken);
    const device = await store.findDeviceByTokenHash(tokenHash);

    if (!device) {
      throw createHttpError(401, 'Invalid or expired extension session.');
    }

    if (device.deviceId !== deviceId) {
      await store.revokeDeviceFamily(device.familyId, 'reuse_detected');
      throw createHttpError(401, 'Extension session is invalid.');
    }

    if (device.revokedAt) {
      await store.revokeDeviceFamily(device.familyId, 'reuse_detected');
      throw createHttpError(
        401,
        'Extension session has been revoked. Please reconnect from the website.'
      );
    }

    if (new Date(device.expiresAt) <= new Date()) {
      await store.revokeDeviceFamily(device.familyId, 'expired');
      throw createHttpError(
        401,
        'Extension session has expired. Please reconnect from the website.'
      );
    }

    const user = await store.findUserById(device.userId);
    if (!user) {
      await store.revokeDeviceFamily(device.familyId, 'revoked_by_user');
      throw createHttpError(401, 'Account not found.');
    }

    const nextRawRefreshToken = generateOpaqueToken();
    const nextTokenHash = hashToken(nextRawRefreshToken);
    const rotated = await store.markDeviceTokenRotated(
      device._id || device.id,
      nextTokenHash
    );

    if (!rotated) {
      await store.revokeDeviceFamily(device.familyId, 'reuse_detected');
      throw createHttpError(
        401,
        'Extension session has been revoked. Please reconnect from the website.'
      );
    }

    const now = new Date();
    const expiresAt = new Date(
      now.getTime() + config.extensionRefreshTokenMaxAgeMs
    );
    const newDevice = await store.createExtensionDevice({
      userId: String(user._id || user.id),
      deviceId: device.deviceId,
      deviceName: device.deviceName,
      tokenHash: nextTokenHash,
      familyId: device.familyId,
      pairedAt: device.pairedAt,
      lastUsedAt: now,
      expiresAt,
      userAgent: String(userAgent || device.userAgent || '').slice(0, 512),
    });

    return {
      accessToken: signExtensionAccessToken({
        userId: user._id || user.id,
        deviceRecordId: newDevice._id || newDevice.id,
        deviceId: newDevice.deviceId,
      }),
      refreshToken: nextRawRefreshToken,
      expiresInMs: config.extensionAccessTokenMaxAgeMs,
      user: toSafeUser(user),
      device: toSafeExtensionDevice(newDevice),
    };
  }

  async function verifyExtensionAccessToken(token) {
    if (!token || typeof token !== 'string') {
      throw createHttpError(401, 'Extension authentication required.');
    }

    let payload;
    try {
      payload = jwt.verify(token, config.jwtExtensionSecret, {
        algorithms: ['HS256'],
      });
    } catch {
      throw createHttpError(401, 'Invalid or expired extension token.');
    }

    if (
      !payload ||
      payload.type !== 'extension' ||
      !payload.sub ||
      !payload.deviceRecordId ||
      !payload.deviceId
    ) {
      throw createHttpError(401, 'Invalid extension authentication token.');
    }

    // Immediate revocation check against active device record
    const activeDevice = await store.findActiveDeviceById(
      payload.deviceRecordId
    );
    if (
      !activeDevice ||
      String(activeDevice.userId) !== String(payload.sub) ||
      activeDevice.deviceId !== payload.deviceId
    ) {
      throw createHttpError(
        401,
        'Extension session has been revoked or expired.'
      );
    }

    const user = await store.findUserById(payload.sub);
    if (!user) {
      throw createHttpError(401, 'Account not found.');
    }

    await store.touchDeviceLastUsed(activeDevice._id || activeDevice.id);

    return {
      user: toSafeUser(user),
      device: toSafeExtensionDevice(activeDevice),
    };
  }

  async function listConnectedDevices(userId) {
    const devices = await store.listActiveDevicesForUser(userId);
    return devices.map(toSafeExtensionDevice);
  }

  async function revokeConnectedDevice(userId, deviceRecordId) {
    const device = await store.findDeviceByIdForUser(userId, deviceRecordId);
    if (!device) {
      throw createHttpError(404, 'Connected extension device not found.');
    }

    await store.revokeDeviceFamily(device.familyId, 'revoked_by_user');
    return {
      revokedDeviceId: String(device._id || device.id),
    };
  }

  async function disconnectExtensionDevice(userId, deviceRecordId) {
    const device = await store.findDeviceByIdForUser(userId, deviceRecordId);
    if (!device) {
      return { disconnected: true };
    }
    await store.revokeDeviceFamily(device.familyId, 'disconnected');
    return { disconnected: true };
  }

  return {
    createPairingAuthorization,
    exchangePairingCode,
    refreshExtensionSession,
    verifyExtensionAccessToken,
    listConnectedDevices,
    revokeConnectedDevice,
    disconnectExtensionDevice,
  };
}
