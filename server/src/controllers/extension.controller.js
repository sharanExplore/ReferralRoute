import { isValidObjectId } from '../validators/common.validator.js';
import {
  validateCreatePairingInput,
  validateExchangePairingInput,
  validateExtensionRefreshInput,
} from '../validators/extension.validator.js';
import { createHttpError } from '../utils/httpError.js';

function createValidationError(errors) {
  return createHttpError(400, errors[0] || 'Invalid request input.', {
    details: errors,
  });
}

/**
 * Creates Express route handlers for extension pairing and device management.
 */
export function createExtensionController({ extensionPairingService }) {
  return {
    async createPairing(req, res, next) {
      try {
        const validation = validateCreatePairingInput(req.body);
        if (!validation.valid) {
          return next(createValidationError(validation.errors));
        }

        const result =
          await extensionPairingService.createPairingAuthorization(
            req.userId,
            validation.data
          );
        return res.status(201).json({
          success: true,
          ...result,
        });
      } catch (err) {
        return next(err);
      }
    },

    async exchangePairing(req, res, next) {
      try {
        const validation = validateExchangePairingInput(req.body);
        if (!validation.valid) {
          return next(createValidationError(validation.errors));
        }

        const result = await extensionPairingService.exchangePairingCode({
          ...validation.data,
          userAgent: req.get('user-agent') || '',
        });
        return res.status(200).json({
          success: true,
          ...result,
        });
      } catch (err) {
        return next(err);
      }
    },

    async refreshExtension(req, res, next) {
      try {
        const validation = validateExtensionRefreshInput(req.body);
        if (!validation.valid) {
          return next(createValidationError(validation.errors));
        }

        const result = await extensionPairingService.refreshExtensionSession({
          ...validation.data,
          userAgent: req.get('user-agent') || '',
        });
        return res.status(200).json({
          success: true,
          ...result,
        });
      } catch (err) {
        return next(err);
      }
    },

    async getStatus(req, res) {
      return res.status(200).json({
        success: true,
        connected: true,
        user: req.user,
        device: req.extensionDevice,
      });
    },

    async disconnectSelf(req, res, next) {
      try {
        await extensionPairingService.disconnectExtensionDevice(
          req.userId,
          req.extensionDevice?.id
        );
        return res.status(200).json({
          success: true,
          message: 'Extension disconnected.',
        });
      } catch (err) {
        return next(err);
      }
    },

    async listDevices(req, res, next) {
      try {
        const devices =
          await extensionPairingService.listConnectedDevices(req.userId);
        return res.status(200).json({
          success: true,
          devices,
        });
      } catch (err) {
        return next(err);
      }
    },

    async revokeDevice(req, res, next) {
      try {
        if (!isValidObjectId(req.params.id)) {
          return next(createHttpError(400, 'Invalid device ID format.'));
        }

        const result = await extensionPairingService.revokeConnectedDevice(
          req.userId,
          req.params.id
        );
        return res.status(200).json({
          success: true,
          message: 'Extension device revoked.',
          ...result,
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
