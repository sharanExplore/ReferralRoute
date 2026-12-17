const OBJECT_ID_HEX_REGEX = /^[0-9a-fA-F]{24}$/;

/**
 * Validates that a route parameter is a 24-character hex MongoDB ObjectId string.
 */
export function isValidObjectId(value) {
  return typeof value === 'string' && OBJECT_ID_HEX_REGEX.test(value);
}

/**
 * Checks whether a hostname belongs to linkedin.com or one of its subdomains.
 */
export function isValidLinkedInHostname(hostname) {
  if (!hostname || typeof hostname !== 'string') return false;
  const lower = hostname.toLowerCase();
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*linkedin\.com$/.test(
    lower
  );
}
