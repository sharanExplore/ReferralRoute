const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Normalizes an email address for lookup and storage.
 */
export function normalizeEmail(email) {
  if (typeof email !== 'string') return '';
  return email.trim().toLowerCase();
}

/**
 * Validates registration payload fields (name, email, password).
 */
export function validateRegisterInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  const errors = [];
  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  const email = normalizeEmail(payload.email);
  const password = typeof payload.password === 'string' ? payload.password : '';

  if (name.length < 2 || name.length > 100) {
    errors.push('Name must be between 2 and 100 characters.');
  }

  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    errors.push('Please provide a valid email address.');
  }

  if (password.length < 8 || password.length > 128) {
    errors.push('Password must be between 8 and 128 characters.');
  } else if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    errors.push('Password must contain at least one letter and one number.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: { name, email, password },
  };
}

/**
 * Validates login payload fields (email, password).
 */
export function validateLoginInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  const errors = [];
  const email = normalizeEmail(payload.email);
  const password = typeof payload.password === 'string' ? payload.password : '';

  if (!email || email.length > 254 || !EMAIL_REGEX.test(email)) {
    errors.push('Please provide a valid email address.');
  }

  if (!password || password.length > 128) {
    errors.push('Password is required.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: { email, password },
  };
}
