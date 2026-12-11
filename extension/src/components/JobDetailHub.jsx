import React from 'react';
import { REFERRAL_STATUSES, getStatusClassName } from '../contact-utils.js';
import { isValidCompanyName } from '../job-utils.js';
import ContactForm from './ContactForm.jsx';

export default function JobDetailHub({
  selectedJob,
  jobContacts,
  isAddingContact,
  editingContactId,
  contactFormData,
  contactFormError,
  onBack,
  onSearchCompanyConnections,
  onOpenJobUrl,
  onStartAddContact,
  onStartEditContact,
  onCancelContactForm,
  onChangeContactField,
  onSaveContact,
  onDeleteContact,
  onQuickStatusChange,
}) {
  const hasValidCompany = isValidCompanyName(selectedJob.company);

  return (
    <>
      {/* Back navigation & Hub badge */}
      <div className="rr-detail-nav-row">
        <button onClick={onBack} className="rr-back-btn">
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          <span>Back to Pipeline</span>
        </button>
        <span className="rr-detail-scope-badge">Job Referral Hub</span>
      </div>

      {/* Opened Job Summary Card */}
      <div className="rr-detail-job-card">
        <div className="rr-detail-job-header-row">
          <div className="rr-company-avatar-small">
            {selectedJob.company
              ? selectedJob.company.charAt(0).toUpperCase()
              : '💼'}
          </div>
          <div className="rr-pipeline-item-identity">
            <h3 className="rr-detail-job-title">{selectedJob.title}</h3>
            <span className="rr-detail-job-company">{selectedJob.company}</span>
          </div>
          <span className="rr-pipeline-status-badge">
            {selectedJob.status || 'Saved'}
          </span>
        </div>

        <div className="rr-pipeline-meta-row">
          {selectedJob.location && (
            <span className="rr-pipeline-meta-pill">
              📍 {selectedJob.location}
            </span>
          )}
          {selectedJob.workplaceType && (
            <span className="rr-pipeline-meta-pill">
              🏢 {selectedJob.workplaceType}
            </span>
          )}
          {selectedJob.salary && (
            <span className="rr-pipeline-meta-pill--salary">
              💰 {selectedJob.salary}
            </span>
          )}
        </div>

        <div className="rr-detail-actions-row">
          <button
            onClick={() => onSearchCompanyConnections(selectedJob.company)}
            disabled={!hasValidCompany}
            className="rr-find-referrals-main-btn"
            title={
              hasValidCompany
                ? 'Open LinkedIn search for connections at this company'
                : 'Company name is missing or not specified'
            }
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
              <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
            </svg>
            Find Referrals
          </button>

          {selectedJob.canonicalUrl && (
            <button
              onClick={() => onOpenJobUrl(selectedJob.canonicalUrl)}
              className="rr-detail-view-job-btn"
              title="Open canonical LinkedIn job page"
            >
              View Job ↗
            </button>
          )}
        </div>
      </div>

      {/* Referral Contacts Section */}
      <div className="rr-contacts-section">
        <div className="rr-contacts-section-header">
          <div className="rr-contacts-title-group">
            <h4 className="rr-contacts-section-title">Referral Contacts</h4>
            <span className="rr-count-badge rr-count-badge--compact">
              {jobContacts.length}
            </span>
          </div>
          {!isAddingContact && !editingContactId && (
            <button onClick={onStartAddContact} className="rr-add-contact-btn">
              + Add Contact
            </button>
          )}
        </div>

        {/* Add / Edit Contact Form */}
        {(isAddingContact || editingContactId) && (
          <ContactForm
            isEditing={Boolean(editingContactId)}
            formData={contactFormData}
            formError={contactFormError}
            onChangeField={onChangeContactField}
            onSubmit={() => onSaveContact(selectedJob.id)}
            onCancel={onCancelContactForm}
          />
        )}

        {/* Contacts List */}
        {jobContacts.length === 0 && !isAddingContact && !editingContactId ? (
          <div className="rr-empty-contacts-card">
            <span className="rr-empty-contacts-icon">👥</span>
            <h5 className="rr-empty-contacts-title">
              No referral contacts tracked yet
            </h5>
            <p className="rr-empty-contacts-desc">
              Search for connections at {selectedJob.company} on LinkedIn and
              track them here to manage your outreach.
            </p>
            <button
              onClick={onStartAddContact}
              className="rr-empty-add-contact-btn"
            >
              + Add First Contact
            </button>
          </div>
        ) : (
          <div className="rr-contacts-list">
            {jobContacts.map((contact) => (
              <div key={contact.id} className="rr-contact-item-card">
                <div className="rr-contact-card-header-row">
                  <div className="rr-contact-card-identity">
                    <div className="rr-contact-avatar">
                      {contact.name
                        ? contact.name.charAt(0).toUpperCase()
                        : '👤'}
                    </div>
                    <div className="rr-contact-identity-text">
                      <h5 className="rr-contact-card-name">{contact.name}</h5>
                      {contact.role ? (
                        <span className="rr-contact-card-role">
                          {contact.role}
                        </span>
                      ) : (
                        <span className="rr-contact-card-role--muted">
                          Role not specified
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Status Selector Dropdown */}
                  <select
                    value={contact.status}
                    onChange={(e) =>
                      onQuickStatusChange(contact.id, e.target.value)
                    }
                    className={`rr-status-dropdown ${getStatusClassName(
                      contact.status
                    )}`}
                    title="Change outreach status"
                  >
                    {REFERRAL_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {status}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Profile Link */}
                {contact.profileUrl && (
                  <div className="rr-contact-url-row">
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 24 24"
                      fill="currentColor"
                      className="rr-contact-url-icon"
                    >
                      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                    </svg>
                    <a
                      href="#profile"
                      onClick={(e) => {
                        e.preventDefault();
                        onOpenJobUrl(contact.profileUrl);
                      }}
                      className="rr-contact-url-link"
                      title={contact.profileUrl}
                    >
                      {contact.profileUrl.replace(
                        /^https?:\/\/(www\.)?linkedin\.com\//i,
                        ''
                      )}
                    </a>
                  </div>
                )}

                {/* Notes */}
                {contact.notes && (
                  <div className="rr-contact-notes-box">
                    <span className="rr-notes-label">Notes:</span>{' '}
                    {contact.notes}
                  </div>
                )}

                {/* Card Actions */}
                <div className="rr-contact-card-actions">
                  <button
                    onClick={() => onStartEditContact(contact)}
                    className="rr-contact-edit-btn"
                    title="Edit contact"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => onDeleteContact(contact.id)}
                    className="rr-contact-delete-btn"
                    title="Delete contact"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
