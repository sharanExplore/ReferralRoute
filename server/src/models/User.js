import mongoose from 'mongoose';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Strips sensitive fields (such as passwordHash) and returns a safe user profile object.
 */
export function toSafeUser(userDoc) {
  if (!userDoc) return null;
  const raw =
    typeof userDoc.toObject === 'function' ? userDoc.toObject() : userDoc;
  return {
    id: String(raw._id || raw.id),
    name: raw.name,
    email: raw.email,
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required.'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters.'],
      maxlength: [100, 'Name must be at most 100 characters.'],
    },
    email: {
      type: String,
      required: [true, 'Email is required.'],
      trim: true,
      lowercase: true,
      maxlength: [254, 'Email must be at most 254 characters.'],
      match: [EMAIL_REGEX, 'Please provide a valid email address.'],
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required.'],
      select: false,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.passwordHash;
        return ret;
      },
    },
    toObject: {
      transform(_doc, ret) {
        ret.id = String(ret._id);
        delete ret._id;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

userSchema.index({ email: 1 }, { unique: true });

export const User =
  mongoose.models.User || mongoose.model('User', userSchema);
