import { CONTACT_STATUSES } from '../models/Contact.js';
import { isValidLinkedInHostname } from './common.validator.js';

const TRACKING_QUERY_PARAMS = new Set([
  'trk',
  'trkinfo',
  'lipi',
  'licu',
  'miniprofileurn',
  'originalsubdomain',
  'original_referer',
  'refid',
  'trackingid',
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'igshid',
  'mc_cid',
  'mc_eid',
  '_hsenc',
  '_hsmi',
  'hsctatracking',
  'midtoken',
  'midsig',
  'otptoken',
  'eid',
  'sid',
  'locale',
]);

function isTrackingParam(paramName) {
  const lower = (paramName || '').toLowerCase();
  return lower.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(lower);
}

/**
 * Validates and normalizes an optional LinkedIn profile URL (/in/ or /pub/).
 */
export function validateAndNormalizeProfileUrl(rawUrl) {
  if (rawUrl === undefined || rawUrl === null || rawUrl === '') {
    return { valid: true, profileUrl: '' };
  }
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'Profile URL must be a string.' };
  }

  let trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: true, profileUrl: '' };
  }
  if (trimmed.length > 500) {
    return {
      valid: false,
      error: 'Profile URL must be at most 500 characters.',
    };
  }

  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (
      (scheme !== 'http' && scheme !== 'https') ||
      !/^https?:\/\//i.test(trimmed)
    ) {
      return {
        valid: false,
        error:
          'Invalid URL protocol. Only HTTP and HTTPS LinkedIn profile URLs are allowed.',
      };
    }
  } else {
    trimmed = 'https://' + trimmed.replace(/^\/+/, '');
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        error:
          'Invalid URL protocol. Only HTTP and HTTPS LinkedIn profile URLs are allowed.',
      };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, error: 'Invalid LinkedIn profile URL.' };
    }
    if (!isValidLinkedInHostname(parsed.hostname)) {
      return {
        valid: false,
        error:
          'Please enter a legitimate LinkedIn profile URL (e.g. https://linkedin.com/in/username).',
      };
    }
    if (!/^\/(in|pub)\/[^/?#]+/i.test(parsed.pathname)) {
      return {
        valid: false,
        error:
          'Please enter a valid LinkedIn profile URL path (e.g. linkedin.com/in/username).',
      };
    }

    const cleanHost = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const cleanPath = parsed.pathname.replace(/\/+$/, '').toLowerCase();

    const keptParams = new URLSearchParams();
    for (const [key, value] of parsed.searchParams.entries()) {
      if (!isTrackingParam(key)) {
        keptParams.append(key, value);
      }
    }
    const queryStr = keptParams.toString();

    return {
      valid: true,
      profileUrl: `https://${cleanHost}${cleanPath}${queryStr ? `?${queryStr}` : ''}`,
    };
  } catch {
    return {
      valid: false,
      error: 'Invalid URL format. Please enter a valid LinkedIn profile URL.',
    };
  }
}

/**
 * Validates payload for POST /api/jobs/:jobId/contacts.
 */
export function validateCreateContactInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  const errors = [];
  const name = typeof payload.name === 'string' ? payload.name.trim() : '';
  if (!name || name.length > 120) {
    errors.push('Contact name is required and must be at most 120 characters.');
  }

  let role = '';
  if (payload.role !== undefined && payload.role !== null) {
    if (typeof payload.role !== 'string') {
      errors.push('Role must be a string.');
    } else {
      role = payload.role.trim();
      if (role.length > 120) {
        errors.push('Role must be at most 120 characters.');
      }
    }
  }

  const urlCheck = validateAndNormalizeProfileUrl(payload.profileUrl);
  if (!urlCheck.valid) {
    errors.push(urlCheck.error);
  }

  let status = 'Not contacted';
  if (payload.status !== undefined) {
    if (!CONTACT_STATUSES.includes(payload.status)) {
      errors.push(
        `Invalid contact status. Allowed values: ${CONTACT_STATUSES.join(', ')}.`
      );
    } else {
      status = payload.status;
    }
  }

  let notes = '';
  if (payload.notes !== undefined && payload.notes !== null) {
    if (typeof payload.notes !== 'string') {
      errors.push('Notes must be a string.');
    } else {
      notes = payload.notes.trim();
      if (notes.length > 2000) {
        errors.push('Notes must be at most 2000 characters.');
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      name,
      role,
      profileUrl: urlCheck.profileUrl,
      status,
      notes,
    },
  };
}

/**
 * Validates payload for PATCH /api/contacts/:id.
 * Explicitly prevents reassigning jobId via update.
 */
export function validateUpdateContactInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  const errors = [];
  const updates = {};

  if (payload.jobId !== undefined) {
    errors.push('Cannot move a contact to another job.');
  }

  if (payload.name !== undefined) {
    const name = typeof payload.name === 'string' ? payload.name.trim() : '';
    if (!name || name.length > 120) {
      errors.push('Contact name must be between 1 and 120 characters.');
    } else {
      updates.name = name;
    }
  }

  if (payload.role !== undefined) {
    if (payload.role === null) {
      updates.role = '';
    } else if (typeof payload.role !== 'string') {
      errors.push('Role must be a string.');
    } else {
      const role = payload.role.trim();
      if (role.length > 120) {
        errors.push('Role must be at most 120 characters.');
      } else {
        updates.role = role;
      }
    }
  }

  if (payload.profileUrl !== undefined) {
    const urlCheck = validateAndNormalizeProfileUrl(payload.profileUrl);
    if (!urlCheck.valid) {
      errors.push(urlCheck.error);
    } else {
      updates.profileUrl = urlCheck.profileUrl;
    }
  }

  if (payload.status !== undefined) {
    if (!CONTACT_STATUSES.includes(payload.status)) {
      errors.push(
        `Invalid contact status. Allowed values: ${CONTACT_STATUSES.join(', ')}.`
      );
    } else {
      updates.status = payload.status;
    }
  }

  if (payload.notes !== undefined) {
    if (payload.notes === null) {
      updates.notes = '';
    } else if (typeof payload.notes !== 'string') {
      errors.push('Notes must be a string.');
    } else {
      const notes = payload.notes.trim();
      if (notes.length > 2000) {
        errors.push('Notes must be at most 2000 characters.');
      } else {
        updates.notes = notes;
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  if (Object.keys(updates).length === 0) {
    return {
      valid: false,
      errors: ['At least one valid contact field must be provided for update.'],
    };
  }

  return { valid: true, data: updates };
}
