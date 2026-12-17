import mongoose from 'mongoose';

const REVOCATION_REASONS = [
  'logout',
  'rotated',
  'reuse_detected',
  'expired',
  'revoked',
];

const refreshSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required.'],
    },
    tokenHash: {
      type: String,
      required: [true, 'Hashed refresh token is required.'],
    },
    familyId: {
      type: String,
      required: [true, 'Session family ID is required.'],
    },
    expiresAt: {
      type: Date,
      required: [true, 'Session expiration timestamp is required.'],
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      enum: {
        values: [...REVOCATION_REASONS, null],
        message: 'Invalid session revocation reason.',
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
    ipAddress: {
      type: String,
      default: '',
      maxlength: 64,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

refreshSessionSchema.index({ tokenHash: 1 }, { unique: true });
refreshSessionSchema.index({ userId: 1, revokedAt: 1 });
refreshSessionSchema.index({ familyId: 1, revokedAt: 1 });
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshSession =
  mongoose.models.RefreshSession ||
  mongoose.model('RefreshSession', refreshSessionSchema);
