import React from 'react';

export default function SettingsTab() {
  return (
    <div className="rr-tab-content">
      <div className="rr-tab-heading-block">
        <h2 className="rr-tab-heading">Extension Settings</h2>
        <p className="rr-tab-desc">
          Manifest V3 permissions and LinkedIn scope.
        </p>
      </div>

      <div className="rr-settings-group">
        <div className="rr-settings-item">
          <div>
            <span className="rr-settings-item-title">Platform Scope</span>
            <p className="rr-settings-item-sub">
              Exclusively restricted to <code>*.linkedin.com</code>
            </p>
          </div>
          <span className="rr-version-tag">LinkedIn Only</span>
        </div>

        <div className="rr-settings-item">
          <div>
            <span className="rr-settings-item-title">Storage Engine</span>
            <p className="rr-settings-item-sub">
              Chrome Local Storage (<code>chrome.storage.local</code>)
            </p>
          </div>
          <span className="rr-version-tag">Persistent</span>
        </div>

        <div className="rr-settings-item">
          <div>
            <span className="rr-settings-item-title">Extension Version</span>
            <p className="rr-settings-item-sub">
              Chrome Extension Manifest V3
            </p>
          </div>
          <span className="rr-version-tag">v1.0.0</span>
        </div>
      </div>
    </div>
  );
}
