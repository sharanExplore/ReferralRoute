/**
 * Creates a standardized HTTP error for centralized errorHandler middleware.
 */
export function createHttpError(statusCode, message, extra = {}) {
  const err = new Error(message);
  err.statusCode = statusCode;
  Object.assign(err, extra);
  return err;
}
