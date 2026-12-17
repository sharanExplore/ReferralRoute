import { isValidObjectId } from '../validators/common.validator.js';
import {
  validateCreateContactInput,
  validateUpdateContactInput,
} from '../validators/contact.validator.js';
import { createHttpError } from '../utils/httpError.js';

function createValidationError(errors) {
  return createHttpError(400, errors[0] || 'Invalid request input.', {
    details: errors,
  });
}

/**
 * Creates Express route handlers for job-scoped and direct contact endpoints.
 */
export function createContactsController({ contactsService }) {
  return {
    async listForJob(req, res, next) {
      try {
        if (!isValidObjectId(req.params.jobId)) {
          return next(createHttpError(400, 'Invalid job ID format.'));
        }

        const contacts = await contactsService.listContactsForJob(
          req.userId,
          req.params.jobId
        );
        return res.status(200).json({
          success: true,
          contacts,
        });
      } catch (err) {
        return next(err);
      }
    },

    async createForJob(req, res, next) {
      try {
        if (!isValidObjectId(req.params.jobId)) {
          return next(createHttpError(400, 'Invalid job ID format.'));
        }

        const validation = validateCreateContactInput(req.body);
        if (!validation.valid) {
          return next(createValidationError(validation.errors));
        }

        const contact = await contactsService.createContact(
          req.userId,
          req.params.jobId,
          validation.data
        );
        return res.status(201).json({
          success: true,
          contact,
        });
      } catch (err) {
        return next(err);
      }
    },

    async update(req, res, next) {
      try {
        if (!isValidObjectId(req.params.id)) {
          return next(createHttpError(400, 'Invalid contact ID format.'));
        }

        const validation = validateUpdateContactInput(req.body);
        if (!validation.valid) {
          return next(createValidationError(validation.errors));
        }

        const contact = await contactsService.updateContact(
          req.userId,
          req.params.id,
          validation.data
        );
        return res.status(200).json({
          success: true,
          contact,
        });
      } catch (err) {
        return next(err);
      }
    },

    async remove(req, res, next) {
      try {
        if (!isValidObjectId(req.params.id)) {
          return next(createHttpError(400, 'Invalid contact ID format.'));
        }

        const result = await contactsService.deleteContact(
          req.userId,
          req.params.id
        );
        return res.status(200).json({
          success: true,
          message: 'Contact deleted.',
          ...result,
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
