/**
 * Handles requests that do not match any registered route.
 */
export function notFoundHandler(req, res, next) {
  const err = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  err.statusCode = 404;
  next(err);
}

/**
 * Centralized Express error-handling middleware.
 */
export function errorHandler(err, req, res, _next) {
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      error: {
        statusCode: 400,
        message: 'Invalid JSON payload.',
      },
    });
  }

  const statusCode =
    Number.isInteger(err?.statusCode) && err.statusCode >= 400
      ? err.statusCode
      : Number.isInteger(err?.status) && err.status >= 400
      ? err.status
      : 500;

  const isProduction = process.env.NODE_ENV === 'production';
  const message =
    statusCode === 500 && isProduction
      ? 'Internal server error.'
      : err?.message || 'Internal server error.';

  return res.status(statusCode).json({
    success: false,
    error: {
      statusCode,
      message,
      ...(Array.isArray(err?.details) ? { details: err.details } : {}),
    },
  });
}
