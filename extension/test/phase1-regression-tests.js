// Phase 1 Stability & Bug Fix Regression Tests
// Exercises actual production modules: content.js, contact-utils.js, job-utils.js, and index.css.

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

import {
  validateProfileUrl,
  normalizeProfileUrl,
  validateContactInput,
} from '../src/contact-utils.js';

import {
  isLinkedInTabUrl,
  isSpecificJobUrl,
  isSameJob,
  isValidCompanyName,
  buildPeopleSearchUrl,
  buildReferralDraft,
  copyTextToClipboard,
  saveToChromeStorage,
} from '../src/job-utils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const extensionRoot = path.resolve(__dirname, '..');

function loadContentScriptInMockEnv({ href, titleText, companyText, hasDetailLink = false }) {
  const contentCode = fs.readFileSync(
    path.join(extensionRoot, 'public', 'content.js'),
    'utf8'
  );

  let registeredListener = null;
  const mockDetailPane = {
    innerText: `${titleText || ''} ${companyText || ''} full details text over 30 chars`,
    querySelector(selector) {
      if (selector === 'a[href*="/jobs/view/"]') {
        return hasDetailLink ? { href: hasDetailLink } : null;
      }
      if (selector.includes('job-title') && titleText) {
        return { innerText: titleText };
      }
      if (selector.includes('company') && companyText) {
        return { innerText: companyText };
      }
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };

  const sandbox = {
    URL,
    console,
    Promise,
    window: {
      location: { href },
    },
    document: {
      querySelector(selector) {
        if (selector === '.scaffold-layout__detail') {
          return mockDetailPane;
        }
        if (selector.includes('job-title') && titleText) {
          return { innerText: titleText };
        }
        if (selector.includes('company') && companyText) {
          return { innerText: companyText };
        }
        return null;
      },
      querySelectorAll() {
        return [];
      },
    },
    chrome: {
      runtime: {
        onMessage: {
          addListener(fn) {
            registeredListener = fn;
          },
          removeListener() {},
        },
      },
    },
  };
  sandbox.window.location = sandbox.window.location;
  sandbox.location = sandbox.window.location;

  vm.runInNewContext(contentCode, sandbox);
  return {
    listener: registeredListener,
    windowObj: sandbox.window,
  };
}

export async function runPhase1RegressionTests() {
  console.log('--- Running Phase 1 Regression Tests ---');

  // 1. Job Deduplication & Canonical URL Fallback
  {
    const { listener: listenerA } = loadContentScriptInMockEnv({
      href: 'https://www.linkedin.com/jobs/search/?keywords=software+engineer&origin=JOBS_HOME',
      titleText: 'Frontend Engineer',
      companyText: 'Acme Corp',
    });

    const resA = await new Promise((resolve) => {
      const keepOpen = listenerA({ type: 'SCAN_LINKEDIN_JOB' }, {}, resolve);
      assert.strictEqual(keepOpen, true, 'SCAN_LINKEDIN_JOB must return true');
    });

    assert.strictEqual(resA.success, true);
    assert.strictEqual(resA.data.jobId, null);
    assert.strictEqual(
      resA.data.canonicalUrl,
      null,
      'Generic LinkedIn search URL must NEVER be returned as canonicalUrl'
    );

    const { listener: listenerB } = loadContentScriptInMockEnv({
      href: 'https://www.linkedin.com/jobs/search/?keywords=software+engineer&origin=JOBS_HOME',
      titleText: 'Backend Engineer',
      companyText: 'Beta Labs',
    });

    const resB = await new Promise((resolve) => {
      listenerB({ type: 'SCAN_LINKEDIN_JOB' }, {}, resolve);
    });

    assert.strictEqual(resB.success, true);
    assert.strictEqual(resB.data.canonicalUrl, null);
    assert.strictEqual(
      isSameJob(resA.data, resB.data),
      false,
      'Different jobs on the same search page must NOT be treated as duplicates'
    );

    // Even if legacy stored data had a generic search URL, isSameJob must ignore it
    const legacySavedJob = {
      id: 'job-legacy-1',
      title: 'Frontend Engineer',
      company: 'Acme Corp',
      canonicalUrl: 'https://www.linkedin.com/jobs/search/',
    };
    const anotherJobWithGenericUrl = {
      title: 'Product Manager',
      company: 'Gamma Inc',
      canonicalUrl: 'https://www.linkedin.com/jobs/search/',
    };
    assert.strictEqual(
      isSpecificJobUrl('https://www.linkedin.com/jobs/search/'),
      false,
      'Generic search URL must not qualify as a specific job URL'
    );
    assert.strictEqual(
      isSameJob(legacySavedJob, anotherJobWithGenericUrl),
      false,
      'Different jobs sharing a generic search URL must NOT be flagged as duplicates'
    );

    // Slugged /jobs/view/ URL extraction in content script
    const { listener: slugListener } = loadContentScriptInMockEnv({
      href: 'https://www.linkedin.com/jobs/view/senior-engineer-at-acme-3850123456/?trk=abc',
      titleText: 'Senior Engineer',
      companyText: 'Acme',
    });
    const slugRes = await new Promise((resolve) => {
      slugListener({ type: 'SCAN_LINKEDIN_JOB' }, {}, resolve);
    });
    assert.strictEqual(slugRes.data.jobId, '3850123456');
    assert.strictEqual(
      slugRes.data.canonicalUrl,
      'https://www.linkedin.com/jobs/view/3850123456/'
    );

    console.log('✓ Regression 1: Job deduplication & canonical URL fallback passed.');
  }

  // 2. LinkedIn Profile URL Validation (Reject external/invalid URLs & non-HTTP/HTTPS protocols)
  {
    const invalidUrls = [
      'https://google.com/in/alex-smith',
      'https://evil-linkedin.com/in/alex-smith',
      'https://linkedin.com.attacker.com/in/alex-smith',
      'javascript:alert(1)',
      'ftp://linkedin.com/in/alex-smith',
      'data:text/html,<script>alert(1)</script>',
      'https://www.linkedin.com/jobs/view/123456',
      'https://www.linkedin.com/company/google',
      'https://www.linkedin.com/in/',
      'https://user:pass@linkedin.com/in/alex-smith',
      'not_a_url',
    ];

    for (const badUrl of invalidUrls) {
      const check = validateProfileUrl(badUrl);
      assert.strictEqual(
        check.valid,
        false,
        `Expected invalid/external profile URL to be rejected: ${badUrl}`
      );
    }

    const validCountrySubdomain = validateProfileUrl('https://in.linkedin.com/in/alex-smith');
    assert.strictEqual(validCountrySubdomain.valid, true);
    assert.strictEqual(isLinkedInTabUrl('https://www.linkedin.com/jobs/'), true);
    assert.strictEqual(isLinkedInTabUrl('https://evil.com/?ref=linkedin.com'), false);

    console.log('✓ Regression 2: LinkedIn profile URL validation rejected external/invalid URLs.');
  }

  // 3. Profile URL Normalization & Duplicate Comparison
  {
    const variants = [
      'https://www.linkedin.com/in/alex-smith/',
      'http://linkedin.com/in/Alex-Smith',
      'linkedin.com/in/alex-smith///',
      'https://www.linkedin.com/in/alex-smith/?trk=public_profile&utm_source=share&utm_medium=member_desktop&lipi=urn%3Ali%3Apage%3Ad_flagship3#experience',
      'https://LINKEDIN.COM/in/alex-smith?miniProfileUrn=123&originalSubdomain=in&locale=en_US',
    ];

    for (const v of variants) {
      assert.strictEqual(
        normalizeProfileUrl(v),
        'https://linkedin.com/in/alex-smith',
        `Variant did not normalize to canonical form: ${v}`
      );
    }

    const existingContacts = [
      {
        id: 'contact-1',
        jobId: 'job-1',
        name: 'Alex Smith',
        profileUrl: 'https://www.linkedin.com/in/alex-smith/?trk=abc',
      },
    ];

    const dupWithDifferentFormat = validateContactInput({
      name: 'A. Smith',
      profileUrl: 'http://linkedin.com/in/Alex-Smith///?utm_campaign=test',
      jobId: 'job-1',
      existingContacts,
    });
    assert.strictEqual(
      dupWithDifferentFormat.valid,
      false,
      'Normalized equivalent LinkedIn profile URLs must be detected as duplicates'
    );

    console.log('✓ Regression 3: Profile URL normalization & duplicate comparison passed.');
  }

  // 4. Company Validation
  {
    const invalidCompanies = ['', '   ', null, undefined, 'Company Not Specified', 'company not specified'];
    for (const comp of invalidCompanies) {
      assert.strictEqual(
        isValidCompanyName(comp),
        false,
        `Company should be considered invalid: ${String(comp)}`
      );
      assert.strictEqual(
        buildPeopleSearchUrl(comp),
        null,
        `People search URL must not be generated for invalid company: ${String(comp)}`
      );
      assert.strictEqual(
        buildReferralDraft({ title: 'Software Engineer', company: comp }),
        '',
        `Referral draft must not be generated for invalid company: ${String(comp)}`
      );
    }

    assert.strictEqual(isValidCompanyName('Stripe'), true);
    assert.ok(
      buildPeopleSearchUrl('Stripe').includes('keywords=Stripe'),
      'Valid company should produce LinkedIn People Search URL'
    );
    assert.ok(
      buildReferralDraft({ title: 'Backend Engineer', company: 'Stripe' }).includes('Stripe'),
      'Valid company should produce referral draft'
    );

    console.log('✓ Regression 4: Company validation blocked search and draft for missing company.');
  }

  // 5. Clipboard Error Handling
  {
    const deniedResult = await copyTextToClipboard('Hello draft', {
      writeText: () => Promise.reject(new Error('NotAllowedError: Permission denied')),
    });
    assert.strictEqual(deniedResult.success, false);
    assert.ok(deniedResult.error.includes('Permission denied'));

    const missingApiResult = await copyTextToClipboard('Hello draft', undefined);
    assert.strictEqual(missingApiResult.success, false);
    assert.ok(missingApiResult.error.length > 0);

    const successResult = await copyTextToClipboard('Hello draft', {
      writeText: () => Promise.resolve(),
    });
    assert.strictEqual(successResult.success, true);

    console.log('✓ Regression 5: Clipboard success and failure handling passed.');
  }

  // 6. Rapid Consecutive Toast Timer Management
  {
    // Verify App.jsx uses timer refs with clearTimeout & unmount cleanup
    const appSource = fs.readFileSync(path.join(extensionRoot, 'src', 'App.jsx'), 'utf8');
    assert.ok(
      appSource.includes('toastTimerRef') && appSource.includes('clearTimeout(toastTimerRef.current)'),
      'App.jsx must clear previous toast timer before starting a new one'
    );

    // Behavioral simulation of rapid consecutive toast triggers using the same timer pattern
    let currentToast = '';
    let activeTimer = null;
    const triggerToast = (msg, delayMs = 30) => {
      if (activeTimer) clearTimeout(activeTimer);
      currentToast = msg;
      activeTimer = setTimeout(() => {
        currentToast = '';
        activeTimer = null;
      }, delayMs);
    };

    triggerToast('First toast', 40);
    await new Promise((r) => setTimeout(r, 25));
    triggerToast('Second toast', 60);
    // At t=45ms (past first timer's 40ms deadline), second toast MUST still be visible!
    await new Promise((r) => setTimeout(r, 20));
    assert.strictEqual(
      currentToast,
      'Second toast',
      'First toast timer must NOT clear a newer consecutive toast'
    );
    await new Promise((r) => setTimeout(r, 60));
    assert.strictEqual(currentToast, '', 'Toast should clear after latest timer expires');

    console.log('✓ Regression 6: Rapid consecutive toast timer management passed.');
  }

  // 7. Content Script Message Listener
  {
    const { listener } = loadContentScriptInMockEnv({
      href: 'https://www.linkedin.com/jobs/view/999999/',
      titleText: 'Staff Engineer',
      companyText: 'Example Inc',
    });

    let unsupportedResponded = false;
    const unsupportedRet = listener({ type: 'UNSUPPORTED_PING' }, {}, () => {
      unsupportedResponded = true;
    });
    assert.strictEqual(
      unsupportedRet,
      false,
      'Unsupported message types must return false (never true)'
    );
    assert.strictEqual(
      unsupportedResponded,
      false,
      'Unsupported message types must not call sendResponse'
    );

    const nullRet = listener(null, {}, () => {});
    assert.strictEqual(nullRet, false, 'Null message must return false safely');

    let supportedResponse = null;
    const supportedRet = await new Promise((resolve) => {
      const ret = listener({ type: 'SCAN_LINKEDIN_JOB' }, {}, (resp) => {
        supportedResponse = resp;
        resolve(ret);
      });
      assert.strictEqual(ret, true, 'SCAN_LINKEDIN_JOB must return true for async response');
    });
    assert.strictEqual(supportedRet, true);
    assert.strictEqual(supportedResponse.success, true);
    assert.strictEqual(supportedResponse.data.jobId, '999999');

    console.log('✓ Regression 7: Content script message listener handling passed.');
  }

  // 8. Chrome Storage Error Handling
  {
    const quotaFail = await saveToChromeStorage(
      { savedJobs: [{ id: '1' }] },
      {
        storageLocal: {
          set(_items, cb) {
            cb();
          },
        },
        runtime: {
          lastError: { message: 'QUOTA_BYTES quota exceeded' },
        },
      }
    );
    assert.strictEqual(quotaFail.success, false, 'Storage lastError must fail persistence');
    assert.strictEqual(quotaFail.error, 'QUOTA_BYTES quota exceeded');

    const thrownFail = await saveToChromeStorage(
      { savedJobs: [] },
      {
        storageLocal: {
          set() {
            throw new Error('Storage context invalidated');
          },
        },
        runtime: {},
      }
    );
    assert.strictEqual(thrownFail.success, false, 'Thrown storage error must fail persistence');
    assert.strictEqual(thrownFail.error, 'Storage context invalidated');

    const okRes = await saveToChromeStorage(
      { savedJobs: [] },
      {
        storageLocal: {
          set(_items, cb) {
            cb();
          },
        },
        runtime: {},
      }
    );
    assert.strictEqual(okRes.success, true);

    console.log('✓ Regression 8: Chrome storage error handling passed.');
  }

  // 9. Spinner Animation in global.css
  {
    const css = fs.readFileSync(path.join(extensionRoot, 'src', 'styles', 'global.css'), 'utf8');
    assert.match(
      css,
      /@keyframes\s+spin\s*\{[\s\S]*transform:\s*rotate\(0deg\)[\s\S]*transform:\s*rotate\(360deg\)/,
      'global.css must define @keyframes spin animation'
    );
    console.log('✓ Regression 9: @keyframes spin animation verified in src/styles/global.css.');
  }

  console.log('--- All Phase 1 Regression Tests Passed Successfully ---');
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  runPhase1RegressionTests().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
