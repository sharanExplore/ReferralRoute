import mongoose from 'mongoose';

const EXTENSION_REVOCATION_REASONS = [
  'rotated',
  'reuse_detected',
  'revoked_by_user',
  'disconnected',
  're_paired',
  'expired',
];

/**
 * Strips sensitive tokenHash metadata and returns a safe connected-device summary.
 */
export function toSafeExtensionDevice(deviceDoc) {
  if (!deviceDoc) return null;
  const raw =
    typeof deviceDoc.toObject === 'function' ? deviceDoc.toObject() : deviceDoc;

  return {
    id: String(raw._id || raw.id),
    deviceId: raw.deviceId,
    deviceName: raw.deviceName || 'Chrome Extension',
    pairedAt: raw.pairedAt ? new Date(raw.pairedAt).toISOString() : null,
    lastUsedAt: raw.lastUsedAt ? new Date(raw.lastUsedAt).toISOString() : null,
    expiresAt: raw.expiresAt ? new Date(raw.expiresAt).toISOString() : null,
    revokedAt: raw.revokedAt ? new Date(raw.revokedAt).toISOString() : null,
  };
}

const extensionDeviceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner userId is required.'],
    },
    deviceId: {
      type: String,
      required: [true, 'Device identifier is required.'],
      trim: true,
      maxlength: [100, 'Device identifier must be at most 100 characters.'],
    },
    deviceName: {
      type: String,
      required: [true, 'Device name is required.'],
      trim: true,
      maxlength: [80, 'Device name must be at most 80 characters.'],
      default: 'Chrome Extension',
    },
    tokenHash: {
      type: String,
      required: [true, 'Hashed extension token is required.'],
    },
    familyId: {
      type: String,
      required: [true, 'Extension token familyId is required.'],
    },
    pairedAt: {
      type: Date,
      default: () => new Date(),
    },
    lastUsedAt: {
      type: Date,
      default: () => new Date(),
    },
    expiresAt: {
      type: Date,
      required: [true, 'Extension credential expiration is required.'],
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      enum: {
        values: [...EXTENSION_REVOCATION_REASONS, null],
        message: 'Invalid extension revocation reason.',
      },
      default: null,
    },
    replacedByTokenHash: {
      type: String,
      default: null,
    },
    userAgent: {
      type: String,
      default: '',
      maxlength: 512,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        return toSafeExtensionDevice(ret);
      },
    },
    toObject: {
      transform(_doc, ret) {
        return toSafeExtensionDevice(ret);
      },
    },
  }
);

extensionDeviceSchema.index({ tokenHash: 1 }, { unique: true });
extensionDeviceSchema.index({ userId: 1, revokedAt: 1, pairedAt: -1 });
extensionDeviceSchema.index({ userId: 1, deviceId: 1, revokedAt: 1 });
extensionDeviceSchema.index({ familyId: 1, revokedAt: 1 });
extensionDeviceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const ExtensionDevice =
  mongoose.models.ExtensionDevice ||
  mongoose.model('ExtensionDevice', extensionDeviceSchema);
