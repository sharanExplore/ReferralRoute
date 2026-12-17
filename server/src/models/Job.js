import mongoose from 'mongoose';

export const ALLOWED_JOB_STATUSES = ['Saved'];

/**
 * Strips internal MongoDB metadata and returns a safe Job DTO.
 */
export function toSafeJob(jobDoc) {
  if (!jobDoc) return null;
  const raw =
    typeof jobDoc.toObject === 'function' ? jobDoc.toObject() : jobDoc;

  return {
    id: String(raw._id || raw.id),
    title: raw.title,
    company: raw.company,
    location: raw.location ?? null,
    workplaceType: raw.workplaceType ?? null,
    employmentType: raw.employmentType ?? null,
    salary: raw.salary ?? null,
    canonicalUrl: raw.canonicalUrl ?? null,
    savedAt: raw.savedAt ? new Date(raw.savedAt).toISOString() : null,
    status: raw.status || 'Saved',
    createdAt: raw.createdAt || null,
    updatedAt: raw.updatedAt || null,
  };
}

const jobSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Owner userId is required.'],
    },
    title: {
      type: String,
      required: [true, 'Job title is required.'],
      trim: true,
      minlength: [1, 'Job title cannot be empty.'],
      maxlength: [200, 'Job title must be at most 200 characters.'],
    },
    company: {
      type: String,
      required: [true, 'Company name is required.'],
      trim: true,
      minlength: [1, 'Company name cannot be empty.'],
      maxlength: [150, 'Company name must be at most 150 characters.'],
    },
    location: {
      type: String,
      trim: true,
      maxlength: [150, 'Location must be at most 150 characters.'],
      default: null,
    },
    workplaceType: {
      type: String,
      trim: true,
      maxlength: [60, 'Workplace type must be at most 60 characters.'],
      default: null,
    },
    employmentType: {
      type: String,
      trim: true,
      maxlength: [60, 'Employment type must be at most 60 characters.'],
      default: null,
    },
    salary: {
      type: String,
      trim: true,
      maxlength: [120, 'Salary must be at most 120 characters.'],
      default: null,
    },
    canonicalUrl: {
      type: String,
      trim: true,
      maxlength: [500, 'Canonical URL must be at most 500 characters.'],
      default: null,
    },
    savedAt: {
      type: Date,
      default: () => new Date(),
    },
    status: {
      type: String,
      enum: {
        values: ALLOWED_JOB_STATUSES,
        message: 'Invalid job status.',
      },
      default: 'Saved',
    },
  },
  {
    timestamps: true,
    versionKey: false,
    toJSON: {
      transform(_doc, ret) {
        return toSafeJob(ret);
      },
    },
    toObject: {
      transform(_doc, ret) {
        return toSafeJob(ret);
      },
    },
  }
);

jobSchema.index({ userId: 1, savedAt: -1, _id: -1 });
jobSchema.index(
  { userId: 1, canonicalUrl: 1 },
  {
    unique: true,
    partialFilterExpression: { canonicalUrl: { $type: 'string' } },
  }
);

export const Job = mongoose.models.Job || mongoose.model('Job', jobSchema);
