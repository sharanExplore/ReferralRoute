import React from 'react';
import { REFERRAL_STATUSES } from '../contact-utils.js';

export default function ContactForm({
  isEditing,
  formData,
  formError,
  onChangeField,
  onSubmit,
  onCancel,
}) {
  return (
    <div className="rr-contact-form-card">
      <div className="rr-contact-form-header">
        <span className="rr-contact-form-title">
          {isEditing ? 'Edit Referral Contact' : 'Track New Referral Contact'}
        </span>
        <button
          onClick={onCancel}
          className="rr-form-close-btn"
          title="Cancel"
        >
          ✕
        </button>
      </div>

      {formError && (
        <div className="rr-form-error-banner">
          <span>⚠️</span>
          <span>{formError}</span>
        </div>
      )}

      <div className="rr-form-fields">
        <div className="rr-form-field">
          <label className="rr-form-label">
            Contact Name <span className="rr-required-star">*</span>
          </label>
          <input
            type="text"
            placeholder="e.g. Alex Morgan"
            value={formData.name}
            onChange={(e) => onChangeField('name', e.target.value)}
            className="rr-form-input"
          />
        </div>

        <div className="rr-form-field">
          <label className="rr-form-label">Role / Job Title</label>
          <input
            type="text"
            placeholder="e.g. Engineering Manager, Senior Designer"
            value={formData.role}
            onChange={(e) => onChangeField('role', e.target.value)}
            className="rr-form-input"
          />
        </div>

        <div className="rr-form-field">
          <label className="rr-form-label">LinkedIn Profile URL</label>
          <input
            type="text"
            placeholder="e.g. linkedin.com/in/alexmorgan"
            value={formData.profileUrl}
            onChange={(e) => onChangeField('profileUrl', e.target.value)}
            className="rr-form-input"
          />
        </div>

        <div className="rr-form-field">
          <label className="rr-form-label">Outreach Status</label>
          <select
            value={formData.status}
            onChange={(e) => onChangeField('status', e.target.value)}
            className="rr-form-select"
          >
            {REFERRAL_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>

        <div className="rr-form-field">
          <label className="rr-form-label">Notes</label>
          <textarea
            placeholder="Outreach notes, mutual connections, conversation notes..."
            value={formData.notes}
            onChange={(e) => onChangeField('notes', e.target.value)}
            className="rr-form-textarea"
          />
        </div>

        <div className="rr-form-btn-row">
          <button onClick={onSubmit} className="rr-form-submit-btn">
            {isEditing ? 'Update Contact' : 'Save Contact'}
          </button>
          <button onClick={onCancel} className="rr-form-cancel-btn">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
