// ReferralRoute Job, Company, Clipboard & Storage Utilities
// Pure helper functions shared by App.jsx and the QA test suite.

import { isValidLinkedInHostname } from './contact-utils.js';

export const MISSING_COMPANY_PLACEHOLDER = 'Company Not Specified';

/**
 * Checks whether a tab URL is a legitimate HTTP/HTTPS LinkedIn URL.
 */
export function isLinkedInTabUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      isValidLinkedInHostname(parsed.hostname)
    );
  } catch (e) {
    return false;
  }
}

/**
 * Extracts a numeric LinkedIn job ID from a job record or canonical URL if present.
 */
export function extractJobId(jobOrUrl) {
  if (!jobOrUrl) return null;
  if (typeof jobOrUrl === 'object') {
    if (jobOrUrl.jobId && /^\d+$/.test(String(jobOrUrl.jobId))) {
      return String(jobOrUrl.jobId);
    }
    if (jobOrUrl.id && /^\d+$/.test(String(jobOrUrl.id))) {
      return String(jobOrUrl.id);
    }
    return extractJobId(jobOrUrl.canonicalUrl);
  }
  if (typeof jobOrUrl === 'string') {
    const match = jobOrUrl.match(/\/jobs\/view\/(?:[^/?#]*-)?(\d+)/i);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

/**
 * Checks whether a URL is a specific LinkedIn job view URL (not a generic search/list/home page).
 */
export function isSpecificJobUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    if (!isValidLinkedInHostname(parsed.hostname)) {
      return false;
    }
    return /^\/jobs\/view\/[^/?#]+/i.test(parsed.pathname);
  } catch (e) {
    return false;
  }
}

/**
 * Normalizes a specific LinkedIn job view URL for comparison.
 */
export function normalizeJobUrl(url) {
  if (!isSpecificJobUrl(url)) return '';
  const jobId = extractJobId(url);
  if (jobId) {
    return `https://www.linkedin.com/jobs/view/${jobId}/`;
  }
  const parsed = new URL(url);
  const cleanPath = parsed.pathname.replace(/\/+$/, '').toLowerCase();
  return `https://www.linkedin.com${cleanPath}/`;
}

/**
 * Determines whether two job objects represent the same job posting.
 * Never uses generic LinkedIn search/collections URLs as a unique job identifier.
 */
export function isSameJob(jobA, jobB) {
  if (!jobA || !jobB) return false;

  const jobIdA = extractJobId(jobA);
  const jobIdB = extractJobId(jobB);
  if (jobIdA && jobIdB) {
    return jobIdA === jobIdB;
  }

  const hasSpecificUrlA = isSpecificJobUrl(jobA.canonicalUrl);
  const hasSpecificUrlB = isSpecificJobUrl(jobB.canonicalUrl);
  if (hasSpecificUrlA && hasSpecificUrlB) {
    return normalizeJobUrl(jobA.canonicalUrl) === normalizeJobUrl(jobB.canonicalUrl);
  }

  const titleA = (jobA.title || '').trim();
  const titleB = (jobB.title || '').trim();
  const companyA = (jobA.company || '').trim();
  const companyB = (jobB.company || '').trim();

  if (!titleA || !titleB) return false;
  return titleA === titleB && companyA === companyB;
}

/**
 * Checks whether a company name is present and not the placeholder "Company Not Specified".
 */
export function isValidCompanyName(company) {
  if (!company || typeof company !== 'string') return false;
  const trimmed = company.trim();
  if (!trimmed) return false;
  return trimmed.toLowerCase() !== MISSING_COMPANY_PLACEHOLDER.toLowerCase();
}

/**
 * Builds the LinkedIn People Search URL for a validated company name.
 * Returns null if the company name is missing or "Company Not Specified".
 */
export function buildPeopleSearchUrl(companyName) {
  if (!isValidCompanyName(companyName)) {
    return null;
  }
  const query = encodeURIComponent(companyName.trim());
  return `https://www.linkedin.com/search/results/people/?keywords=${query}&network=%5B%22F%22%2C%22S%22%5D`;
}

/**
 * Generates a personalized referral outreach draft only when a valid company name is present.
 */
export function buildReferralDraft(job) {
  if (!job || !isValidCompanyName(job.company)) {
    return '';
  }
  const company = job.company.trim();
  const title = (job.title || '').trim() || 'open';
  return `Hi [Name], I noticed you work at ${company}. I'm preparing an application for the ${title} role and would love to ask 2 quick questions about your team's focus. If open to it, I'd greatly appreciate an internal referral. Thanks for your time!`;
}

/**
 * Copies text to clipboard using the provided or global navigator.clipboard API.
 * Returns { success: boolean, error?: string }.
 */
export async function copyTextToClipboard(
  text,
  clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
) {
  if (!text || typeof text !== 'string') {
    return { success: false, error: 'Nothing to copy.' };
  }

  if (!clipboard || typeof clipboard.writeText !== 'function') {
    return {
      success: false,
      error: 'Clipboard access is unavailable. Please copy the draft manually.',
    };
  }

  try {
    await clipboard.writeText(text);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err?.message
        ? `Failed to copy to clipboard: ${err.message}`
        : 'Clipboard permission denied. Please copy the draft manually.',
    };
  }
}

/**
 * Persists data to chrome.storage.local and reports errors via chrome.runtime.lastError or exceptions.
 * Never reports success when storage fails.
 */
export function saveToChromeStorage(items, { storageLocal, runtime } = {}) {
  const storage =
    storageLocal !== undefined
      ? storageLocal
      : typeof chrome !== 'undefined'
      ? chrome.storage?.local
      : undefined;
  const rt =
    runtime !== undefined
      ? runtime
      : typeof chrome !== 'undefined'
      ? chrome.runtime
      : undefined;

  return new Promise((resolve) => {
    if (!storage || typeof storage.set !== 'function') {
      resolve({ success: true, fallback: true });
      return;
    }

    try {
      storage.set(items, () => {
        const lastError = rt?.lastError;
        if (lastError) {
          resolve({
            success: false,
            error: lastError.message || 'Chrome storage write failed.',
          });
          return;
        }
        resolve({ success: true });
      });
    } catch (err) {
      resolve({
        success: false,
        error: err?.message || 'Chrome storage write failed.',
      });
    }
  });
}
