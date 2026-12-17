import { isValidObjectId } from '../validators/common.validator.js';
import {
  validateCreateJobInput,
  validateUpdateJobInput,
  validatePaginationQuery,
} from '../validators/job.validator.js';
import { createHttpError } from '../utils/httpError.js';

function createValidationError(errors) {
  return createHttpError(400, errors[0] || 'Invalid request input.', {
    details: errors,
  });
}

/**
 * Creates Express route handlers for /api/jobs endpoints.
 */
export function createJobsController({ jobsService }) {
  return {
    async list(req, res, next) {
      try {
        const paginationCheck = validatePaginationQuery(req.query);
        if (!paginationCheck.valid) {
          return next(createValidationError(paginationCheck.errors));
        }

        const result = await jobsService.listJobs(
          req.userId,
          paginationCheck.data
        );
        return res.status(200).json({
          success: true,
          ...result,
        });
      } catch (err) {
        return next(err);
      }
    },

    async create(req, res, next) {
      try {
        const validation = validateCreateJobInput(req.body);
        if (!validation.valid) {
          return next(createValidationError(validation.errors));
        }

        const job = await jobsService.createJob(req.userId, validation.data);
        return res.status(201).json({
          success: true,
          job,
        });
      } catch (err) {
        return next(err);
      }
    },

    async getById(req, res, next) {
      try {
        if (!isValidObjectId(req.params.id)) {
          return next(createHttpError(400, 'Invalid job ID format.'));
        }

        const job = await jobsService.getJobById(req.userId, req.params.id);
        return res.status(200).json({
          success: true,
          job,
        });
      } catch (err) {
        return next(err);
      }
    },

    async update(req, res, next) {
      try {
        if (!isValidObjectId(req.params.id)) {
          return next(createHttpError(400, 'Invalid job ID format.'));
        }

        const validation = validateUpdateJobInput(req.body);
        if (!validation.valid) {
          return next(createValidationError(validation.errors));
        }

        const job = await jobsService.updateJob(
          req.userId,
          req.params.id,
          validation.data
        );
        return res.status(200).json({
          success: true,
          job,
        });
      } catch (err) {
        return next(err);
      }
    },

    async remove(req, res, next) {
      try {
        if (!isValidObjectId(req.params.id)) {
          return next(createHttpError(400, 'Invalid job ID format.'));
        }

        const result = await jobsService.deleteJob(req.userId, req.params.id);
        return res.status(200).json({
          success: true,
          message: 'Job and associated contacts deleted.',
          ...result,
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
