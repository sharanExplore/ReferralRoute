import React from 'react';
import { filterContactsByJob } from '../contact-utils.js';
import { isValidCompanyName } from '../job-utils.js';
import JobDetailHub from './JobDetailHub.jsx';

export default function PipelineTab({
  savedJobs,
  contacts,
  selectedJobId,
  onSelectJob,
  onBackFromJob,
  onRemoveFromPipeline,
  onSearchCompanyConnections,
  onOpenJobUrl,
  isAddingContact,
  editingContactId,
  contactFormData,
  contactFormError,
  onStartAddContact,
  onStartEditContact,
  onCancelContactForm,
  onChangeContactField,
  onSaveContact,
  onDeleteContact,
  onQuickStatusChange,
}) {
  const selectedJob =
    selectedJobId && savedJobs.find((j) => j.id === selectedJobId);

  if (selectedJob) {
    const jobContacts = filterContactsByJob(contacts, selectedJob.id);
    return (
      <div className="rr-tab-content">
        <JobDetailHub
          selectedJob={selectedJob}
          jobContacts={jobContacts}
          isAddingContact={isAddingContact}
          editingContactId={editingContactId}
          contactFormData={contactFormData}
          contactFormError={contactFormError}
          onBack={onBackFromJob}
          onSearchCompanyConnections={onSearchCompanyConnections}
          onOpenJobUrl={onOpenJobUrl}
          onStartAddContact={onStartAddContact}
          onStartEditContact={onStartEditContact}
          onCancelContactForm={onCancelContactForm}
          onChangeContactField={onChangeContactField}
          onSaveContact={onSaveContact}
          onDeleteContact={onDeleteContact}
          onQuickStatusChange={onQuickStatusChange}
        />
      </div>
    );
  }

  return (
    <div className="rr-tab-content">
      <div className="rr-tab-heading-block">
        <div className="rr-tab-title-row">
          <h2 className="rr-tab-heading">Saved Jobs Pipeline</h2>
          <span className="rr-count-badge">
            {savedJobs.length} {savedJobs.length === 1 ? 'Job' : 'Jobs'}
          </span>
        </div>
        <p className="rr-tab-desc">
          Click any job to open and manage its tracked referral contacts.
        </p>
      </div>

      {savedJobs.length === 0 ? (
        <div className="rr-empty-pipeline-card">
          <span className="rr-empty-icon">📂</span>
          <h4 className="rr-empty-title">No Jobs Saved Yet</h4>
          <p className="rr-empty-desc">
            Open a LinkedIn job posting and click &quot;Save Job to Route&quot;
            on the Capture tab to track it here.
          </p>
        </div>
      ) : (
        <div className="rr-pipeline-list">
          {savedJobs.map((job) => {
            const jobContacts = filterContactsByJob(contacts, job.id);
            const hasValidCompany = isValidCompanyName(job.company);

            return (
              <div key={job.id} className="rr-pipeline-item">
                <div
                  className="rr-pipeline-item-clickable-header"
                  onClick={() => onSelectJob(job.id)}
                  title="Click to view details and manage referral contacts"
                >
                  <div className="rr-pipeline-item-identity">
                    <h4 className="rr-pipeline-job-title">{job.title}</h4>
                    <span className="rr-pipeline-company">{job.company}</span>
                  </div>
                  <span className="rr-pipeline-status-badge">
                    {job.status || 'Saved'}
                  </span>
                </div>

                <div className="rr-pipeline-meta-row">
                  {job.location && (
                    <span className="rr-pipeline-meta-pill">
                      📍 {job.location}
                    </span>
                  )}
                  {job.workplaceType && (
                    <span className="rr-pipeline-meta-pill">
                      🏢 {job.workplaceType}
                    </span>
                  )}
                  {job.salary && (
                    <span className="rr-pipeline-meta-pill--salary">
                      💰 {job.salary}
                    </span>
                  )}
                  <span className="rr-pipeline-contacts-pill">
                    👤 {jobContacts.length}{' '}
                    {jobContacts.length === 1 ? 'Contact' : 'Contacts'}
                  </span>
                </div>

                <div className="rr-pipeline-actions">
                  <button
                    onClick={() => onSelectJob(job.id)}
                    className="rr-pipeline-manage-contacts-btn"
                    title="Open job and manage referral contacts"
                  >
                    Manage Contacts ({jobContacts.length})
                  </button>

                  <button
                    onClick={() => onSearchCompanyConnections(job.company)}
                    disabled={!hasValidCompany}
                    className="rr-pipeline-referral-btn"
                    title={
                      hasValidCompany
                        ? 'Search referral contacts for this company on LinkedIn'
                        : 'Company name is missing or not specified'
                    }
                  >
                    Find Referrals
                  </button>

                  {job.canonicalUrl && (
                    <button
                      onClick={() => onOpenJobUrl(job.canonicalUrl)}
                      className="rr-pipeline-link-btn"
                      title="Open canonical LinkedIn job page"
                    >
                      View ↗
                    </button>
                  )}

                  <button
                    onClick={() => onRemoveFromPipeline(job)}
                    className="rr-pipeline-delete-btn"
                    title="Remove from pipeline"
                  >
                    ✕
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
