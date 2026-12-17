import { ALLOWED_JOB_STATUSES } from '../models/Job.js';
import { isValidLinkedInHostname } from './common.validator.js';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

/**
 * Normalizes and validates an optional canonical LinkedIn job URL.
 * Generic search/collections URLs normalize to null so they are never used as unique job IDs.
 */
export function validateAndNormalizeJobUrl(rawUrl) {
  if (rawUrl === undefined || rawUrl === null || rawUrl === '') {
    return { valid: true, canonicalUrl: null };
  }
  if (typeof rawUrl !== 'string') {
    return { valid: false, error: 'Canonical URL must be a string.' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: true, canonicalUrl: null };
  }
  if (trimmed.length > 500) {
    return {
      valid: false,
      error: 'Canonical URL must be at most 500 characters.',
    };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        error: 'Canonical URL must use HTTP or HTTPS protocol.',
      };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, error: 'Canonical URL is invalid.' };
    }
    if (!isValidLinkedInHostname(parsed.hostname)) {
      return {
        valid: false,
        error: 'Canonical URL must be a valid LinkedIn URL.',
      };
    }

    // Specific /jobs/view/<slug-or-id> URL
    if (/^\/jobs\/view\/[^/?#]+/i.test(parsed.pathname)) {
      const idMatch = parsed.pathname.match(
        /\/jobs\/view\/(?:[^/?#]*-)?(\d+)/i
      );
      if (idMatch && idMatch[1]) {
        return {
          valid: true,
          canonicalUrl: `https://www.linkedin.com/jobs/view/${idMatch[1]}/`,
        };
      }
      const cleanPath = parsed.pathname.replace(/\/+$/, '').toLowerCase();
      return {
        valid: true,
        canonicalUrl: `https://www.linkedin.com${cleanPath}/`,
      };
    }

    // Search URL with ?currentJobId=<digits>
    const currentJobId = parsed.searchParams.get('currentJobId');
    if (currentJobId && /^\d+$/.test(currentJobId)) {
      return {
        valid: true,
        canonicalUrl: `https://www.linkedin.com/jobs/view/${currentJobId}/`,
      };
    }

    // Generic LinkedIn job search/list URLs cannot serve as unique canonical identifiers
    return { valid: true, canonicalUrl: null };
  } catch {
    return { valid: false, error: 'Canonical URL format is invalid.' };
  }
}

function validateOptionalStringField(value, fieldLabel, maxLength, errors) {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== 'string') {
    errors.push(`${fieldLabel} must be a string or null.`);
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLength) {
    errors.push(`${fieldLabel} must be at most ${maxLength} characters.`);
    return undefined;
  }
  return trimmed;
}

/**
 * Validates payload for POST /api/jobs.
 */
export function validateCreateJobInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  const errors = [];
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const company =
    typeof payload.company === 'string' ? payload.company.trim() : '';

  if (!title || title.length > 200) {
    errors.push('Job title is required and must be at most 200 characters.');
  }
  if (!company || company.length > 150) {
    errors.push('Company name is required and must be at most 150 characters.');
  }

  const location = validateOptionalStringField(
    payload.location,
    'Location',
    150,
    errors
  );
  const workplaceType = validateOptionalStringField(
    payload.workplaceType,
    'Workplace type',
    60,
    errors
  );
  const employmentType = validateOptionalStringField(
    payload.employmentType,
    'Employment type',
    60,
    errors
  );
  const salary = validateOptionalStringField(
    payload.salary,
    'Salary',
    120,
    errors
  );

  const urlCheck = validateAndNormalizeJobUrl(payload.canonicalUrl);
  if (!urlCheck.valid) {
    errors.push(urlCheck.error);
  }

  let savedAt = new Date();
  if (payload.savedAt !== undefined && payload.savedAt !== null) {
    const parsedDate = new Date(payload.savedAt);
    if (Number.isNaN(parsedDate.getTime())) {
      errors.push('savedAt must be a valid ISO date string.');
    } else {
      savedAt = parsedDate;
    }
  }

  let status = 'Saved';
  if (payload.status !== undefined) {
    if (!ALLOWED_JOB_STATUSES.includes(payload.status)) {
      errors.push('Invalid job status. Only "Saved" is supported.');
    } else {
      status = payload.status;
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: {
      title,
      company,
      location: location ?? null,
      workplaceType: workplaceType ?? null,
      employmentType: employmentType ?? null,
      salary: salary ?? null,
      canonicalUrl: urlCheck.canonicalUrl,
      savedAt,
      status,
    },
  };
}

/**
 * Validates payload for PATCH /api/jobs/:id.
 */
export function validateUpdateJobInput(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  const errors = [];
  const updates = {};

  if (payload.title !== undefined) {
    const title = typeof payload.title === 'string' ? payload.title.trim() : '';
    if (!title || title.length > 200) {
      errors.push('Job title must be between 1 and 200 characters.');
    } else {
      updates.title = title;
    }
  }

  if (payload.company !== undefined) {
    const company =
      typeof payload.company === 'string' ? payload.company.trim() : '';
    if (!company || company.length > 150) {
      errors.push('Company name must be between 1 and 150 characters.');
    } else {
      updates.company = company;
    }
  }

  const optionalSpecs = [
    ['location', 'Location', 150],
    ['workplaceType', 'Workplace type', 60],
    ['employmentType', 'Employment type', 60],
    ['salary', 'Salary', 120],
  ];
  for (const [key, label, maxLen] of optionalSpecs) {
    if (payload[key] !== undefined) {
      const val = validateOptionalStringField(
        payload[key],
        label,
        maxLen,
        errors
      );
      if (val !== undefined) {
        updates[key] = val;
      }
    }
  }

  if (payload.canonicalUrl !== undefined) {
    const urlCheck = validateAndNormalizeJobUrl(payload.canonicalUrl);
    if (!urlCheck.valid) {
      errors.push(urlCheck.error);
    } else {
      updates.canonicalUrl = urlCheck.canonicalUrl;
    }
  }

  if (payload.status !== undefined) {
    if (!ALLOWED_JOB_STATUSES.includes(payload.status)) {
      errors.push('Invalid job status. Only "Saved" is supported.');
    } else {
      updates.status = payload.status;
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  if (Object.keys(updates).length === 0) {
    return {
      valid: false,
      errors: ['At least one valid job field must be provided for update.'],
    };
  }

  return { valid: true, data: updates };
}

/**
 * Validates pagination query parameters (?page=1&limit=20).
 */
export function validatePaginationQuery(query = {}) {
  const errors = [];
  let page = DEFAULT_PAGE;
  let limit = DEFAULT_LIMIT;

  if (query.page !== undefined && query.page !== '') {
    const parsedPage = Number(query.page);
    if (!Number.isInteger(parsedPage) || parsedPage < 1) {
      errors.push('page must be a positive integer.');
    } else {
      page = parsedPage;
    }
  }

  if (query.limit !== undefined && query.limit !== '') {
    const parsedLimit = Number(query.limit);
    if (
      !Number.isInteger(parsedLimit) ||
      parsedLimit < 1 ||
      parsedLimit > MAX_LIMIT
    ) {
      errors.push(`limit must be an integer between 1 and ${MAX_LIMIT}.`);
    } else {
      limit = parsedLimit;
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    data: { page, limit },
  };
}
