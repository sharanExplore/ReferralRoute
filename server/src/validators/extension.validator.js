/**
 * Normalizes a human-typed pairing code by removing whitespace/dashes and uppercasing.
 */
export function normalizePairingCode(rawCode) {
  if (typeof rawCode !== 'string') return '';
  return rawCode.replace(/[\s-]+/g, '').toUpperCase();
}

/**
 * Validates optional body for POST /api/extension/pairing.
 */
export function validateCreatePairingInput(payload) {
  if (payload === undefined || payload === null) {
    return { valid: true, data: { deviceName: '' } };
  }
  if (typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  let deviceName = '';
  if (payload.deviceName !== undefined && payload.deviceName !== null) {
    if (typeof payload.deviceName !== 'string') {
      return { valid: false, errors: ['Device name must be a string.'] };
    }
    deviceName = payload.deviceName.trim();
    if (deviceName.length > 80) {
      return {
        valid: false,
        errors: ['Device name must be at most 80 characters.'],
      };
    }
  }

  return { valid: true, data: { deviceName } };
}

/**
 * Validates payload for POST /api/extension/pair.
 */
export function validateExchangePairingInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  const errors = [];
  const normalizedCode = normalizePairingCode(payload.pairingCode);
  if (!/^[A-Z0-9]{8,24}$/.test(normalizedCode)) {
    errors.push('Please enter a valid pairing code.');
  }

  const deviceId =
    typeof payload.deviceId === 'string' ? payload.deviceId.trim() : '';
  if (deviceId.length < 8 || deviceId.length > 100) {
    errors.push('A valid deviceId (8-100 characters) is required.');
  }

  let deviceName = 'Chrome Extension';
  if (payload.deviceName !== undefined && payload.deviceName !== null) {
    if (typeof payload.deviceName !== 'string') {
      errors.push('Device name must be a string.');
    } else {
      const trimmed = payload.deviceName.trim();
      if (trimmed.length > 80) {
        errors.push('Device name must be at most 80 characters.');
      } else if (trimmed.length > 0) {
        deviceName = trimmed;
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      pairingCode: normalizedCode,
      deviceId,
      deviceName,
    },
  };
}

/**
 * Validates payload for POST /api/extension/refresh.
 */
export function validateExtensionRefreshInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  const errors = [];
  const refreshToken =
    typeof payload.refreshToken === 'string'
      ? payload.refreshToken.trim()
      : '';
  if (!refreshToken || refreshToken.length > 512) {
    errors.push('Refresh token is required.');
  }

  const deviceId =
    typeof payload.deviceId === 'string' ? payload.deviceId.trim() : '';
  if (deviceId.length < 8 || deviceId.length > 100) {
    errors.push('A valid deviceId is required.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: { refreshToken, deviceId },
  };
}
