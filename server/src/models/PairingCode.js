import mongoose from 'mongoose';

const pairingCodeSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner userId is required.'],
    },
    codeHash: {
      type: String,
      required: [true, 'Hashed pairing code is required.'],
    },
    deviceName: {
      type: String,
      trim: true,
      maxlength: [80, 'Device name must be at most 80 characters.'],
      default: '',
    },
    expiresAt: {
      type: Date,
      required: [true, 'Pairing expiration timestamp is required.'],
    },
    usedAt: {
      type: Date,
      default: null,
    },
    usedByDeviceId: {
      type: String,
      default: null,
      maxlength: 100,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

pairingCodeSchema.index({ codeHash: 1 }, { unique: true });
pairingCodeSchema.index({ userId: 1, usedAt: 1, revokedAt: 1 });
pairingCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PairingCode =
  mongoose.models.PairingCode ||
  mongoose.model('PairingCode', pairingCodeSchema);
