import mongoose from 'mongoose';

export const CONTACT_STATUSES = [
  'Not contacted',
  'Messaged',
  'Replied',
  'Referral received',
];

/**
 * Strips internal MongoDB metadata and returns a safe Contact DTO.
 */
export function toSafeContact(contactDoc) {
  if (!contactDoc) return null;
  const raw =
    typeof contactDoc.toObject === 'function'
      ? contactDoc.toObject()
      : contactDoc;

  return {
    id: String(raw._id || raw.id),
    jobId: String(raw.jobId),
    name: raw.name,
    role: raw.role ?? '',
    profileUrl: raw.profileUrl ?? '',
    status: raw.status || 'Not contacted',
    notes: raw.notes ?? '',
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

const contactSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner userId is required.'],
    },
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      required: [true, 'Associated jobId is required.'],
    },
    name: {
      type: String,
      required: [true, 'Contact name is required.'],
      trim: true,
      minlength: [1, 'Contact name cannot be empty.'],
      maxlength: [120, 'Contact name must be at most 120 characters.'],
    },
    role: {
      type: String,
      trim: true,
      maxlength: [120, 'Role must be at most 120 characters.'],
      default: '',
    },
    profileUrl: {
      type: String,
      trim: true,
      maxlength: [500, 'Profile URL must be at most 500 characters.'],
      default: '',
    },
    status: {
      type: String,
      enum: {
        values: CONTACT_STATUSES,
        message: 'Invalid contact outreach status.',
      },
      default: 'Not contacted',
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [2000, 'Notes must be at most 2000 characters.'],
      default: '',
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        return toSafeContact(ret);
      },
    },
    toObject: {
      transform(_doc, ret) {
        return toSafeContact(ret);
      },
    },
  }
);

contactSchema.index({ userId: 1, jobId: 1, createdAt: -1 });
contactSchema.index(
  { userId: 1, jobId: 1, profileUrl: 1 },
  {
    unique: true,
    partialFilterExpression: { profileUrl: { $gt: '' } },
  }
);

export const Contact =
  mongoose.models.Contact || mongoose.model('Contact', contactSchema);
