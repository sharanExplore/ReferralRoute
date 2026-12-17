import {
  validateRegisterInput,
  validateLoginInput,
} from '../validators/auth.validator.js';
import {
  REFRESH_COOKIE_NAME,
  setAuthCookies,
  clearAuthCookies,
} from '../utils/cookies.js';

function createValidationError(errors) {
  const err = new Error(errors[0] || 'Invalid request input.');
  err.statusCode = 400;
  err.details = errors;
  return err;
}

/**
 * Creates Express route handlers for user registration, login, refresh, logout, and current user.
 */
export function createAuthController({ authService, config }) {
  return {
    async register(req, res, next) {
      try {
        const validation = validateRegisterInput(req.body);
        if (!validation.valid) {
          return next(createValidationError(validation.errors));
        }

        const sessionBundle = await authService.registerUser({
          ...validation.data,
          userAgent: req.get('user-agent') || '',
          ipAddress: req.ip || '',
        });

        setAuthCookies(res, sessionBundle, config);

        return res.status(201).json({
          success: true,
          user: sessionBundle.user,
        });
      } catch (err) {
        return next(err);
      }
    },

    async login(req, res, next) {
      try {
        const validation = validateLoginInput(req.body);
        if (!validation.valid) {
          return next(createValidationError(validation.errors));
        }

        const sessionBundle = await authService.loginUser({
          ...validation.data,
          userAgent: req.get('user-agent') || '',
          ipAddress: req.ip || '',
        });

        setAuthCookies(res, sessionBundle, config);

        return res.status(200).json({
          success: true,
          user: sessionBundle.user,
        });
      } catch (err) {
        return next(err);
      }
    },

    async refresh(req, res, next) {
      try {
        const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
        const sessionBundle = await authService.refreshUserSession({
          refreshToken: rawRefreshToken,
          userAgent: req.get('user-agent') || '',
          ipAddress: req.ip || '',
        });

        setAuthCookies(res, sessionBundle, config);

        return res.status(200).json({
          success: true,
          user: sessionBundle.user,
        });
      } catch (err) {
        if (err?.clearCookies) {
          clearAuthCookies(res, config);
        }
        return next(err);
      }
    },

    async logout(req, res, next) {
      try {
        const rawRefreshToken = req.cookies?.[REFRESH_COOKIE_NAME];
        await authService.logoutSession({ refreshToken: rawRefreshToken });
        clearAuthCookies(res, config);

        return res.status(200).json({
          success: true,
          message: 'Logged out successfully.',
        });
      } catch (err) {
        return next(err);
      }
    },

    async me(req, res) {
      return res.status(200).json({
        success: true,
        user: req.user,
      });
    },
  };
}
