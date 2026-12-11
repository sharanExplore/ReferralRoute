import React from 'react';

export default function CaptureTab({
  scanStatus,
  detectedJob,
  errorMessage,
  isCurrentJobSaved,
  hasValidDetectedCompany,
  referralDraftTemplate,
  showFullDescription,
  onToggleDescription,
  showArchInfo,
  onToggleArchInfo,
  copiedDraft,
  onRetryScan,
  onToggleSaveJob,
  onSearchCompanyConnections,
  onOpenJobUrl,
  onCopyReferralDraft,
}) {
  return (
    <>
      {/* Status: SCANNING */}
      {scanStatus === 'SCANNING' && (
        <div className="rr-state-card">
          <div className="rr-spinner" />
          <h3 className="rr-state-title">Scanning LinkedIn Page...</h3>
          <p className="rr-state-desc">
            Reading active job listing details, company, and location.
          </p>
        </div>
      )}

      {/* Status: NOT LINKEDIN */}
      {scanStatus === 'NOT_LINKEDIN' && (
        <div className="rr-state-card">
          <div className="rr-state-icon-circle">
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#60a5fa"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
              <rect x="2" y="9" width="4" height="12" />
              <circle cx="4" cy="4" r="2" />
            </svg>
          </div>
          <h3 className="rr-state-title">LinkedIn Exclusive</h3>
          <p className="rr-state-desc">
            ReferralRoute only operates on LinkedIn job postings. Please
            open a job listing on LinkedIn and click Scan.
          </p>
          <button
            onClick={() => onOpenJobUrl('https://www.linkedin.com/jobs/')}
            className="rr-secondary-action-btn"
          >
            Go to LinkedIn Jobs
          </button>
        </div>
      )}

      {/* Status: NO JOB DETECTED */}
      {scanStatus === 'NO_JOB' && (
        <div className="rr-state-card">
          <div className="rr-state-icon-circle--warn">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#f59e0b"
              strokeWidth="2"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h3 className="rr-state-title">No Job Listing Detected</h3>
          <p className="rr-state-desc">{errorMessage}</p>
          <div className="rr-tips-box">
            <strong>How to use:</strong>
            <ul className="rr-tips-list">
              <li>
                Open any job on <code>linkedin.com/jobs/view/...</code>
              </li>
              <li>Or select a job from LinkedIn Search results</li>
              <li>Then click the Scan button above</li>
            </ul>
          </div>
          <button onClick={onRetryScan} className="rr-primary-action-btn">
            Retry Scan
          </button>
        </div>
      )}

      {/* Status: ERROR */}
      {scanStatus === 'ERROR' && (
        <div className="rr-state-card">
          <div className="rr-state-icon-circle--warn">
            <svg
              width="22"
              height="22"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#ef4444"
              strokeWidth="2"
            >
              <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
          </div>
          <h3 className="rr-state-title">Detection Error</h3>
          <p className="rr-state-desc">{errorMessage}</p>
          <button onClick={onRetryScan} className="rr-primary-action-btn">
            Retry Connection
          </button>
        </div>
      )}

      {/* Status: SUCCESS (Detected Real LinkedIn Job) */}
      {scanStatus === 'SUCCESS' && detectedJob && (
        <>
          {/* Detected Job Card */}
          <section className="rr-card">
            <div className="rr-card-header-row">
              <div className="rr-company-avatar">
                {detectedJob.company
                  ? detectedJob.company.charAt(0).toUpperCase()
                  : '💼'}
              </div>
              <div className="rr-card-header-content">
                <div className="rr-card-badge-row">
                  <span className="rr-company-name">
                    {detectedJob.company || 'Company Not Specified'}
                  </span>
                  <span className="rr-live-detected-badge">
                    ● Live Detected
                  </span>
                </div>
                <h2 className="rr-job-title">{detectedJob.title}</h2>
                {detectedJob.location ? (
                  <p className="rr-location-text">📍 {detectedJob.location}</p>
                ) : (
                  <p className="rr-missing-field-text">
                    Location not specified on page
                  </p>
                )}
              </div>
            </div>

            {/* Metadata Chips (Only renders if present on page) */}
            <div className="rr-meta-row">
              {detectedJob.workplaceType && (
                <span className="rr-meta-badge">
                  🏢 {detectedJob.workplaceType}
                </span>
              )}
              {detectedJob.employmentType && (
                <span className="rr-meta-badge">
                  ⏱ {detectedJob.employmentType}
                </span>
              )}
              {detectedJob.salary && (
                <span className="rr-meta-badge--salary">
                  💰 {detectedJob.salary}
                </span>
              )}
            </div>

            {/* Canonical URL preview */}
            {detectedJob.canonicalUrl && (
              <div className="rr-canonical-url-row">
                <span className="rr-url-label">Canonical:</span>
                <a
                  href="#job"
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenJobUrl(detectedJob.canonicalUrl);
                  }}
                  className="rr-url-link"
                  title={detectedJob.canonicalUrl}
                >
                  {detectedJob.canonicalUrl.replace(
                    'https://www.linkedin.com',
                    ''
                  )}
                </a>
              </div>
            )}

            {/* Description Snippet */}
            {detectedJob.description && (
              <div className="rr-description-section">
                <div className="rr-description-header">
                  <span className="rr-desc-title">Job Description</span>
                  <button
                    onClick={onToggleDescription}
                    className="rr-expand-desc-btn"
                  >
                    {showFullDescription ? 'Collapse' : 'Expand'}
                  </button>
                </div>
                <p
                  className={
                    showFullDescription
                      ? 'rr-description-full'
                      : 'rr-description-snippet'
                  }
                >
                  {detectedJob.description}
                </p>
              </div>
            )}

            {/* Save Job Action CTA */}
            <div className="rr-cta-row">
              <button
                onClick={onToggleSaveJob}
                className={
                  isCurrentJobSaved ? 'rr-saved-btn' : 'rr-primary-btn'
                }
              >
                {isCurrentJobSaved ? (
                  <>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    Saved to Pipeline (Click to Remove)
                  </>
                ) : (
                  <>
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                    </svg>
                    Save Job to Route
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Referral-Finding Workflow Section */}
          <section className="rr-workflow-section">
            <div className="rr-section-header-row">
              <div className="rr-section-title-group">
                <h3 className="rr-section-title">Referral Route Workflow</h3>
              </div>
              <span className="rr-company-highlight">
                {detectedJob.company}
              </span>
            </div>

            {/* Transparent Honest Notice */}
            <div className="rr-honest-notice-card">
              <div className="rr-notice-icon">ℹ️</div>
              <div className="rr-notice-content">
                <strong className="rr-notice-strong">
                  Employee Discovery In Development
                </strong>
                <p className="rr-notice-text">
                  Scanning a job post and retrieving verified employee rosters
                  are distinct operations. Automatic employee matching is not
                  yet connected.
                </p>
              </div>
            </div>

            {/* Immediate Action: Live LinkedIn People Search */}
            <div className="rr-referral-action-card">
              <h4 className="rr-referral-card-heading">
                {hasValidDetectedCompany
                  ? `Find Connections at ${detectedJob.company}`
                  : 'Company Name Required for People Search'}
              </h4>
              <p className="rr-referral-card-desc">
                {hasValidDetectedCompany
                  ? `Filter LinkedIn for 1st & 2nd degree connections currently working at ${detectedJob.company} to ask for an internal referral.`
                  : 'A valid company name was not detected on this listing. LinkedIn People Search is disabled until a company is identified.'}
              </p>
              <button
                onClick={() => onSearchCompanyConnections(detectedJob.company)}
                disabled={!hasValidDetectedCompany}
                className="rr-linkedin-search-btn"
                title={
                  hasValidDetectedCompany
                    ? `Search connections at ${detectedJob.company}`
                    : 'Company name is missing or not specified'
                }
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                </svg>
                Search 1st & 2nd Connections on LinkedIn
              </button>
            </div>

            {/* Outreach Message Drafter */}
            <div className="rr-draft-card">
              <div className="rr-draft-header">
                <span className="rr-draft-label">
                  Personalized Outreach Draft
                </span>
                <button
                  onClick={() => onCopyReferralDraft(referralDraftTemplate)}
                  disabled={!hasValidDetectedCompany}
                  className="rr-copy-draft-btn"
                  title={
                    hasValidDetectedCompany
                      ? 'Copy outreach draft to clipboard'
                      : 'Referral draft unavailable without a valid company name'
                  }
                >
                  {copiedDraft ? '✓ Copied' : '📋 Copy Draft'}
                </button>
              </div>
              <textarea
                readOnly
                value={referralDraftTemplate}
                placeholder="Referral draft unavailable: company name not specified on this job listing."
                className="rr-draft-textarea"
              />
            </div>

            {/* Architecture & Discovery Info Drawer */}
            <div className="rr-arch-drawer">
              <button
                onClick={onToggleArchInfo}
                className="rr-arch-toggle-btn"
              >
                <span>⚙️ What is needed for automated referral discovery?</span>
                <span>{showArchInfo ? '▲' : '▼'}</span>
              </button>
              {showArchInfo && (
                <div className="rr-arch-content">
                  <p className="rr-arch-step">
                    <strong>1. LinkedIn Directory Access:</strong> Automated
                    discovery requires permissioned company directory indexing
                    or official LinkedIn API credentials.
                  </p>
                  <p className="rr-arch-step">
                    <strong>2. Connection Graph Mapping:</strong> Matching
                    1st-degree past colleagues vs 2nd-degree mutual introducers.
                  </p>
                  <p className="rr-arch-step">
                    <strong>3. Backend Pipeline:</strong> Securely mapping user
                    networks to target employer domain rosters without scraping
                    risks.
                  </p>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </>
  );
}
