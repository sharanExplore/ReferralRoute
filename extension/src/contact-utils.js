// ReferralRoute Referral Contact Utilities & Validation
// Pure helper functions for contact management, URL validation, and duplicate checking.

export const REFERRAL_STATUSES = [
  'Not contacted',
  'Messaged',
  'Replied',
  'Referral received',
];

/**
 * Returns the semantic CSS class modifier for a referral contact status.
 */
export function getStatusClassName(status) {
  switch (status) {
    case 'Messaged':
      return 'rr-status--messaged';
    case 'Replied':
      return 'rr-status--replied';
    case 'Referral received':
      return 'rr-status--referral-received';
    case 'Not contacted':
    default:
      return 'rr-status--not-contacted';
  }
}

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
 * Checks whether a hostname is a legitimate linkedin.com domain or subdomain.
 */
export function isValidLinkedInHostname(hostname) {
  if (!hostname || typeof hostname !== 'string') return false;
  const lower = hostname.toLowerCase();
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*linkedin\.com$/.test(lower);
}

/**
 * Normalizes a LinkedIn profile URL to its canonical form for reliable storage and comparison:
 * - Enforces https:// protocol
 * - Lowercases hostname and strips leading www.
 * - Lowercases path and strips unnecessary trailing slashes
 * - Strips tracking query parameters and URL hash fragments
 */
export function normalizeProfileUrl(url) {
  if (!url || typeof url !== 'string' || !url.trim()) {
    return '';
  }

  let trimmed = url.trim();
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    trimmed = 'https://' + trimmed.replace(/^\/+/, '');
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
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
    return `https://${cleanHost}${cleanPath}${queryStr ? `?${queryStr}` : ''}`;
  } catch (e) {
    return trimmed.toLowerCase();
  }
}

/**
 * Validates LinkedIn profile URLs.
 * Allows empty URLs (as profile URL is optional).
 * Accepts only HTTP/HTTPS URLs on legitimate linkedin.com domains with a profile path (/in/ or /pub/).
 * Automatically prepends https:// if protocol is omitted.
 */
export function validateProfileUrl(url) {
  if (!url || typeof url !== 'string' || !url.trim()) {
    return { valid: true, cleanUrl: '' };
  }

  let trimmed = url.trim();
  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if ((scheme !== 'http' && scheme !== 'https') || !/^https?:\/\//i.test(trimmed)) {
      return {
        valid: false,
        message: 'Invalid URL protocol. Only HTTP and HTTPS LinkedIn profile URLs are allowed.',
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
        message: 'Invalid URL protocol. Only HTTP and HTTPS LinkedIn profile URLs are allowed.',
      };
    }
    if (parsed.username || parsed.password) {
      return {
        valid: false,
        message: 'Invalid LinkedIn profile URL.',
      };
    }
    if (!isValidLinkedInHostname(parsed.hostname)) {
      return {
        valid: false,
        message: 'Please enter a legitimate LinkedIn profile URL (e.g. https://linkedin.com/in/username).',
      };
    }
    if (!/^\/(in|pub)\/[^/?#]+/i.test(parsed.pathname)) {
      return {
        valid: false,
        message: 'Please enter a valid LinkedIn profile URL path (e.g. linkedin.com/in/username).',
      };
    }
    return {
      valid: true,
      cleanUrl: parsed.href,
      normalizedUrl: normalizeProfileUrl(parsed.href),
    };
  } catch (e) {
    return {
      valid: false,
      message: 'Invalid URL format. Please enter a valid LinkedIn profile URL.',
    };
  }
}

/**
 * Validates contact input fields before saving.
 * Checks for required name, valid LinkedIn profile URL, and duplicates within the same saved job.
 */
export function validateContactInput({
  name,
  profileUrl,
  jobId,
  existingContacts = [],
  currentContactId = null,
}) {
  const cleanName = (name || '').trim();
  if (!cleanName) {
    return { valid: false, error: 'Contact name is required.' };
  }

  if (!jobId) {
    return { valid: false, error: 'Please select a saved job for this contact.' };
  }

  const urlCheck = validateProfileUrl(profileUrl);
  if (!urlCheck.valid) {
    return { valid: false, error: urlCheck.message };
  }

  const normalizedInputUrl = urlCheck.cleanUrl
    ? normalizeProfileUrl(urlCheck.cleanUrl)
    : '';

  // Duplicate check scoped to the same job
  const isDuplicate = existingContacts.some((c) => {
    if (c.id === currentContactId) return false;
    if (c.jobId !== jobId) return false;

    // Duplicate by canonical normalized profile URL (if both provided)
    if (normalizedInputUrl && c.profileUrl) {
      if (normalizeProfileUrl(c.profileUrl) === normalizedInputUrl) {
        return true;
      }
    }

    // Duplicate by contact name (case-insensitive)
    if (c.name && c.name.trim().toLowerCase() === cleanName.toLowerCase()) {
      return true;
    }

    return false;
  });

  if (isDuplicate) {
    return {
      valid: false,
      error: 'A contact with this name or LinkedIn URL is already tracked for this job.',
    };
  }

  return {
    valid: true,
    data: {
      cleanName,
      cleanUrl: normalizedInputUrl,
    },
  };
}

/**
 * Creates a normalized contact record.
 */
export function createContactRecord({
  jobId,
  name,
  role = '',
  profileUrl = '',
  status = 'Not contacted',
  notes = '',
}) {
  const now = new Date().toISOString();
  return {
    id: `contact-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    jobId,
    name: name.trim(),
    role: (role || '').trim(),
    profileUrl: profileUrl ? profileUrl.trim() : '',
    status: REFERRAL_STATUSES.includes(status) ? status : 'Not contacted',
    notes: (notes || '').trim(),
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Updates an existing contact record, validating status and updating the updatedAt timestamp.
 */
export function updateContactRecord(contact, updates = {}) {
  const now = new Date().toISOString();
  const nextStatus = updates.status && REFERRAL_STATUSES.includes(updates.status)
    ? updates.status
    : contact.status;

  return {
    ...contact,
    ...updates,
    status: nextStatus,
    name: updates.name !== undefined ? updates.name.trim() : contact.name,
    role: updates.role !== undefined ? updates.role.trim() : contact.role,
    profileUrl: updates.profileUrl !== undefined ? updates.profileUrl.trim() : contact.profileUrl,
    notes: updates.notes !== undefined ? updates.notes.trim() : contact.notes,
    updatedAt: now,
  };
}

/**
 * Filters contacts associated with a specific saved job.
 */
export function filterContactsByJob(contacts = [], jobId) {
  if (!jobId) return [];
  return contacts.filter((c) => c.jobId === jobId);
}

/**
 * Removes a specific contact by its ID.
 */
export function removeContactById(contacts = [], contactId) {
  return contacts.filter((c) => c.id !== contactId);
}

/**
 * Removes all contacts associated with a given job (for cascading deletion).
 */
export function removeContactsForJob(contacts = [], jobId) {
  return contacts.filter((c) => c.jobId !== jobId);
}

/**
 * Calculates count of contacts for each referral status.
 */
export function calculateStatusMetrics(contacts = []) {
  const metrics = {
    total: contacts.length,
    'Not contacted': 0,
    'Messaged': 0,
    'Replied': 0,
    'Referral received': 0,
  };

  for (const c of contacts) {
    if (metrics[c.status] !== undefined) {
      metrics[c.status]++;
    }
  }

  return metrics;
}

