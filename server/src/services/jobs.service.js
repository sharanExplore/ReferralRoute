import { Job, toSafeJob } from '../models/Job.js';
import { Contact } from '../models/Contact.js';
import { getDatabaseStatus } from '../config/db.js';
import { createHttpError } from '../utils/httpError.js';

/**
 * Default Mongoose-backed persistence store for saved jobs.
 */
export function createMongooseJobStore() {
  function assertDbConnected() {
    if (!getDatabaseStatus().connected) {
      throw createHttpError(503, 'Database service is currently unavailable.');
    }
  }

  return {
    async listJobsForUser(userId, { page, limit }) {
      assertDbConnected();
      const skip = (page - 1) * limit;
      const filter = { userId };

      const [jobs, total] = await Promise.all([
        Job.find(filter)
          .sort({ savedAt: -1, _id: -1 })
          .skip(skip)
          .limit(limit)
          .exec(),
        Job.countDocuments(filter).exec(),
      ]);

      return { jobs, total };
    },

    async findJobByIdForUser(userId, jobId) {
      assertDbConnected();
      return Job.findOne({ _id: jobId, userId }).exec();
    },

    async findJobByCanonicalUrl(userId, canonicalUrl, excludeJobId = null) {
      assertDbConnected();
      if (!canonicalUrl) return null;
      const filter = { userId, canonicalUrl };
      if (excludeJobId) {
        filter._id = { $ne: excludeJobId };
      }
      return Job.findOne(filter).exec();
    },

    async createJob(jobData) {
      assertDbConnected();
      try {
        return await Job.create(jobData);
      } catch (err) {
        if (err?.code === 11000) {
          throw createHttpError(
            409,
            'A job with this canonical URL is already saved.'
          );
        }
        throw err;
      }
    },

    async updateJobForUser(userId, jobId, updates) {
      assertDbConnected();
      try {
        return await Job.findOneAndUpdate(
          { _id: jobId, userId },
          { $set: updates },
          { new: true, runValidators: true }
        ).exec();
      } catch (err) {
        if (err?.code === 11000) {
          throw createHttpError(
            409,
            'A job with this canonical URL is already saved.'
          );
        }
        throw err;
      }
    },

    async deleteJobAndContactsForUser(userId, jobId) {
      assertDbConnected();
      const deletedJob = await Job.findOneAndDelete({
        _id: jobId,
        userId,
      }).exec();
      if (!deletedJob) {
        return null;
      }
      const contactResult = await Contact.deleteMany({ userId, jobId }).exec();
      return {
        job: deletedJob,
        deletedContactsCount: contactResult?.deletedCount || 0,
      };
    },
  };
}

/**
 * Creates the job management service with user-scoped access control and deduplication.
 */
export function createJobsService({ store = createMongooseJobStore() } = {}) {
  return {
    async listJobs(userId, { page, limit }) {
      const { jobs, total } = await store.listJobsForUser(userId, {
        page,
        limit,
      });
      const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

      return {
        jobs: jobs.map(toSafeJob),
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1 && totalPages > 0,
        },
      };
    },

    async createJob(userId, data) {
      if (data.canonicalUrl) {
        const duplicate = await store.findJobByCanonicalUrl(
          userId,
          data.canonicalUrl
        );
        if (duplicate) {
          throw createHttpError(
            409,
            'A job with this canonical URL is already saved.'
          );
        }
      }

      const created = await store.createJob({
        ...data,
        userId,
      });
      return toSafeJob(created);
    },

    async getJobById(userId, jobId) {
      const job = await store.findJobByIdForUser(userId, jobId);
      if (!job) {
        throw createHttpError(404, 'Job not found.');
      }
      return toSafeJob(job);
    },

    async updateJob(userId, jobId, updates) {
      if (updates.canonicalUrl) {
        const duplicate = await store.findJobByCanonicalUrl(
          userId,
          updates.canonicalUrl,
          jobId
        );
        if (duplicate) {
          throw createHttpError(
            409,
            'A job with this canonical URL is already saved.'
          );
        }
      }

      const updated = await store.updateJobForUser(userId, jobId, updates);
      if (!updated) {
        throw createHttpError(404, 'Job not found.');
      }
      return toSafeJob(updated);
    },

    async deleteJob(userId, jobId) {
      const result = await store.deleteJobAndContactsForUser(userId, jobId);
      if (!result) {
        throw createHttpError(404, 'Job not found.');
      }
      return {
        deletedJobId: String(result.job._id || result.job.id),
        deletedContactsCount: result.deletedContactsCount,
      };
    },
  };
}
