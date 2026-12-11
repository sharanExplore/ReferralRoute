import React from 'react';
import {
  calculateStatusMetrics,
  getStatusClassName,
} from '../contact-utils.js';

export default function ReferralsTab({
  contacts,
  savedJobs,
  detectedJob,
  hasValidDetectedCompany,
  onSearchCompanyConnections,
}) {
  const metrics = calculateStatusMetrics(contacts);

  return (
    <div className="rr-tab-content">
      <div className="rr-tab-heading-block">
        <h2 className="rr-tab-heading">Referral Engine</h2>
        <p className="rr-tab-desc">
          Strategic workflows and outreach tracking across saved opportunities.
        </p>
      </div>

      {/* Outreach Pipeline Metrics Grid */}
      <div className="rr-metrics-container">
        <div className="rr-metrics-header">
          <span className="rr-metrics-title">Outreach Pipeline Status</span>
          <span className="rr-count-badge">
            {metrics.total} Total{' '}
            {metrics.total === 1 ? 'Contact' : 'Contacts'}
          </span>
        </div>
        <div className="rr-metrics-grid">
          <div className="rr-metric-card">
            <span className="rr-metric-number">
              {metrics['Not contacted']}
            </span>
            <span className="rr-metric-label">Not Contacted</span>
          </div>
          <div className="rr-metric-card rr-metric-card--messaged">
            <span className="rr-metric-number">{metrics['Messaged']}</span>
            <span className="rr-metric-label">Messaged</span>
          </div>
          <div className="rr-metric-card rr-metric-card--replied">
            <span className="rr-metric-number">{metrics['Replied']}</span>
            <span className="rr-metric-label">Replied</span>
          </div>
          <div className="rr-metric-card rr-metric-card--received">
            <span className="rr-metric-number">
              {metrics['Referral received']}
            </span>
            <span className="rr-metric-label">Referral Recv</span>
          </div>
        </div>
      </div>

      {/* Tracked Contacts Quick List (if contacts exist) */}
      {contacts.length > 0 && (
        <div className="rr-all-contacts-card">
          <div className="rr-all-contacts-header">
            <span className="rr-all-contacts-title">Tracked Contacts</span>
            <span className="rr-all-contacts-sub">Across Pipeline</span>
          </div>
          <div className="rr-all-contacts-list">
            {contacts.slice(0, 6).map((c) => {
              const job = savedJobs.find((j) => j.id === c.jobId);
              return (
                <div key={c.id} className="rr-all-contact-row">
                  <div className="rr-all-contact-info">
                    <span className="rr-all-contact-name">{c.name}</span>
                    <span className="rr-all-contact-job">
                      {c.role ? `${c.role} · ` : ''}
                      {job?.company || 'Saved Job'}
                    </span>
                  </div>
                  <span
                    className={`rr-mini-status-badge ${getStatusClassName(
                      c.status
                    )}`}
                  >
                    {c.status}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="rr-referral-explainer-card">
        <div className="rr-explainer-header">
          <span className="rr-explainer-badge">Architecture Roadmap</span>
          <h3 className="rr-explainer-title">Two Distinct Capabilities</h3>
        </div>
        <div className="rr-comparison-grid">
          <div className="rr-comp-box--active">
            <span className="rr-comp-status">✓ Active in v1.0</span>
            <h4 className="rr-comp-title">
              Job DOM Extraction & Contact Tracking
            </h4>
            <p className="rr-comp-text">
              Inspects LinkedIn postings, saves pipeline jobs, and tracks
              employee referral contacts with 4-stage outreach states.
            </p>
          </div>
          <div className="rr-comp-box--next">
            <span className="rr-comp-status--pending">⌛ Upcoming Phase</span>
            <h4 className="rr-comp-title">
              Automated Network Graph Discovery
            </h4>
            <p className="rr-comp-text">
              Requires authenticated directory permissions or backend graph
              syncing to automatically index 1st & 2nd degree team connections.
            </p>
          </div>
        </div>
      </div>

      {detectedJob && hasValidDetectedCompany && (
        <div className="rr-active-job-context-card">
          <span className="rr-active-job-context-label">
            Active Target Company:
          </span>
          <div className="rr-active-job-context-row">
            <strong>{detectedJob.company}</strong>
            <button
              onClick={() => onSearchCompanyConnections(detectedJob.company)}
              className="rr-quick-search-btn"
            >
              Search Employees ↗
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
