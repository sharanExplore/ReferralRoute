import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  validateContactInput,
  createContactRecord,
  updateContactRecord,
  removeContactById,
  removeContactsForJob,
} from './contact-utils.js';
import {
  isLinkedInTabUrl,
  isSameJob,
  isSpecificJobUrl,
  isValidCompanyName,
  buildPeopleSearchUrl,
  buildReferralDraft,
  copyTextToClipboard,
  saveToChromeStorage,
} from './job-utils.js';
import CaptureTab from './components/CaptureTab.jsx';
import PipelineTab from './components/PipelineTab.jsx';
import ReferralsTab from './components/ReferralsTab.jsx';
import SettingsTab from './components/SettingsTab.jsx';
import BottomNavigation from './components/BottomNavigation.jsx';

export default function App() {
  const [activeTab, setActiveTab] = useState('capture');
  const [scanStatus, setScanStatus] = useState('SCANNING'); // 'SCANNING' | 'SUCCESS' | 'NOT_LINKEDIN' | 'NO_JOB' | 'ERROR'
  const [detectedJob, setDetectedJob] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [savedJobs, setSavedJobs] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [isAddingContact, setIsAddingContact] = useState(false);
  const [editingContactId, setEditingContactId] = useState(null);
  const [contactFormData, setContactFormData] = useState({
    name: '',
    role: '',
    profileUrl: '',
    status: 'Not contacted',
    notes: '',
  });
  const [contactFormError, setContactFormError] = useState('');
  const [toastMessage, setToastMessage] = useState('');
  const [showFullDescription, setShowFullDescription] = useState(false);
  const [showArchInfo, setShowArchInfo] = useState(false);
  const [copiedDraft, setCopiedDraft] = useState(false);

  const toastTimerRef = useRef(null);
  const copyTimerRef = useRef(null);

  const triggerToast = useCallback((msg) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToastMessage(msg);
    toastTimerRef.current = setTimeout(() => {
      setToastMessage('');
      toastTimerRef.current = null;
    }, 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  // Load saved jobs and referral contacts from chrome.storage.local
  const loadSavedData = useCallback(() => {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['savedJobs', 'referralContacts', 'contacts'], (result) => {
        if (chrome.runtime?.lastError) {
          triggerToast(
            `Failed to load saved data: ${chrome.runtime.lastError.message || 'Storage error'}`
          );
          return;
        }
        if (result && Array.isArray(result.savedJobs)) {
          setSavedJobs(result.savedJobs);
        } else {
          setSavedJobs([]);
        }

        const loadedContacts = result?.referralContacts || result?.contacts;
        if (Array.isArray(loadedContacts)) {
          setContacts(loadedContacts);
        } else {
          setContacts([]);
        }
      });
    }
  }, [triggerToast]);

  // Scan the active tab for LinkedIn job postings
  const scanActiveTab = useCallback(() => {
    setScanStatus('SCANNING');
    setErrorMessage('');
    setDetectedJob(null);

    const scanStartTime = Date.now();
    const renderWithFeedbackDelay = (fn) => {
      const elapsed = Date.now() - scanStartTime;
      const minDelay = 250; // Ensure user visibly sees loading state during scans
      if (elapsed < minDelay) {
        setTimeout(fn, minDelay - elapsed);
      } else {
        fn();
      }
    };

    if (typeof chrome === 'undefined' || !chrome.tabs) {
      // Running outside Chrome Extension environment (e.g. standalone browser test)
      renderWithFeedbackDelay(() => {
        setScanStatus('NOT_LINKEDIN');
        setErrorMessage(
          'Chrome extension API not detected. Please run this inside Chrome with the extension loaded.'
        );
      });
      return;
    }

    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const currentTab = tabs && tabs[0];
      if (!currentTab || !currentTab.url) {
        renderWithFeedbackDelay(() => {
          setScanStatus('ERROR');
          setErrorMessage('Unable to inspect active browser tab.');
        });
        return;
      }

      // Strictly enforce LinkedIn-only
      if (!isLinkedInTabUrl(currentTab.url)) {
        renderWithFeedbackDelay(() => {
          setScanStatus('NOT_LINKEDIN');
          setErrorMessage(
            'ReferralRoute exclusively supports LinkedIn. Please navigate to a LinkedIn job posting.'
          );
        });
        return;
      }

      const processExtractionResponse = (response) => {
        if (!response) {
          setScanStatus('ERROR');
          setErrorMessage(
            'Unable to communicate with the LinkedIn page. Please reload the tab and retry.'
          );
          return;
        }

        if (response.success && response.data) {
          setDetectedJob(response.data);
          setScanStatus('SUCCESS');
        } else {
          setScanStatus('NO_JOB');
          setErrorMessage(
            response.message ||
              'No job listing detected on this page. Please make sure a job listing is active or selected.'
          );
        }
      };

      // Check if content script responds, otherwise inject dynamically
      const handleScanResponse = (response) => {
        if (chrome.runtime.lastError) {
          // Attempt dynamic injection with scripting API
          if (chrome.scripting) {
            chrome.scripting.executeScript(
              {
                target: { tabId: currentTab.id },
                files: ['content.js'],
              },
              () => {
                if (chrome.runtime.lastError) {
                  renderWithFeedbackDelay(() => {
                    setScanStatus('ERROR');
                    setErrorMessage(
                      'Could not connect to the LinkedIn page. Please reload the LinkedIn tab (F5) and retry.'
                    );
                  });
                  return;
                }
                // Retry sending message after script injection
                chrome.tabs.sendMessage(
                  currentTab.id,
                  { type: 'SCAN_LINKEDIN_JOB' },
                  (retryRes) => {
                    if (chrome.runtime.lastError) {
                      renderWithFeedbackDelay(() => {
                        setScanStatus('ERROR');
                        setErrorMessage(
                          'Could not establish connection to the LinkedIn page. Please refresh the tab.'
                        );
                      });
                      return;
                    }
                    renderWithFeedbackDelay(() => {
                      processExtractionResponse(retryRes);
                    });
                  }
                );
              }
            );
            return;
          }

          renderWithFeedbackDelay(() => {
            setScanStatus('ERROR');
            setErrorMessage(
              'Unable to communicate with the page. Please refresh your LinkedIn tab.'
            );
          });
          return;
        }

        renderWithFeedbackDelay(() => {
          processExtractionResponse(response);
        });
      };

      chrome.tabs.sendMessage(
        currentTab.id,
        { type: 'SCAN_LINKEDIN_JOB' },
        handleScanResponse
      );
    });
  }, []);

  useEffect(() => {
    loadSavedData();
    scanActiveTab();
  }, [loadSavedData, scanActiveTab]);

  // Check if current detected job is saved (never matches on generic search URLs)
  const isCurrentJobSaved = Boolean(
    detectedJob && savedJobs.some((j) => isSameJob(j, detectedJob))
  );

  // Save or remove job in chrome.storage.local (with cascading contact cleanup)
  const handleToggleSaveJob = async () => {
    if (!detectedJob) return;

    if (isCurrentJobSaved) {
      const jobToRemove = savedJobs.find((j) => isSameJob(j, detectedJob));
      const updatedJobs = savedJobs.filter((j) => !isSameJob(j, detectedJob));
      const updatedContacts = jobToRemove
        ? removeContactsForJob(contacts, jobToRemove.id)
        : contacts;

      const storageResult = await saveToChromeStorage({
        savedJobs: updatedJobs,
        referralContacts: updatedContacts,
      });

      if (!storageResult.success) {
        triggerToast(`Could not remove job: ${storageResult.error || 'Storage error.'}`);
        return;
      }

      setSavedJobs(updatedJobs);
      setContacts(updatedContacts);
      if (jobToRemove && selectedJobId === jobToRemove.id) {
        setSelectedJobId(null);
      }
      triggerToast('Job removed from saved pipeline.');
    } else {
      const validCanonicalUrl = isSpecificJobUrl(detectedJob.canonicalUrl)
        ? detectedJob.canonicalUrl
        : null;
      const jobRecord = {
        id: detectedJob.jobId || `job-${Date.now()}`,
        jobId: detectedJob.jobId || null,
        title: detectedJob.title,
        company: detectedJob.company,
        location: detectedJob.location,
        workplaceType: detectedJob.workplaceType,
        employmentType: detectedJob.employmentType,
        salary: detectedJob.salary,
        canonicalUrl: validCanonicalUrl,
        savedAt: new Date().toISOString(),
        status: 'Saved',
      };

      const updated = [jobRecord, ...savedJobs];
      const storageResult = await saveToChromeStorage({ savedJobs: updated });

      if (!storageResult.success) {
        triggerToast(`Could not save job: ${storageResult.error || 'Storage error.'}`);
        return;
      }

      setSavedJobs(updated);
      triggerToast('Job saved to ReferralRoute pipeline!');
    }
  };

  // Remove specific job from pipeline tab (with cascading contact cleanup)
  const handleRemoveFromPipeline = async (jobToRemove) => {
    const updatedJobs = savedJobs.filter((j) => j.id !== jobToRemove.id);
    const updatedContacts = removeContactsForJob(contacts, jobToRemove.id);

    const storageResult = await saveToChromeStorage({
      savedJobs: updatedJobs,
      referralContacts: updatedContacts,
    });

    if (!storageResult.success) {
      triggerToast(`Could not remove job: ${storageResult.error || 'Storage error.'}`);
      return;
    }

    setSavedJobs(updatedJobs);
    setContacts(updatedContacts);
    if (selectedJobId === jobToRemove.id) {
      setSelectedJobId(null);
    }
    triggerToast('Removed job and associated contacts from pipeline.');
  };

  // Contact CRUD Handlers
  const handleStartAddContact = () => {
    setEditingContactId(null);
    setContactFormData({
      name: '',
      role: '',
      profileUrl: '',
      status: 'Not contacted',
      notes: '',
    });
    setContactFormError('');
    setIsAddingContact(true);
  };

  const handleStartEditContact = (contact) => {
    setIsAddingContact(false);
    setEditingContactId(contact.id);
    setContactFormData({
      name: contact.name || '',
      role: contact.role || '',
      profileUrl: contact.profileUrl || '',
      status: contact.status || 'Not contacted',
      notes: contact.notes || '',
    });
    setContactFormError('');
  };

  const handleCancelContactForm = () => {
    setIsAddingContact(false);
    setEditingContactId(null);
    setContactFormData({
      name: '',
      role: '',
      profileUrl: '',
      status: 'Not contacted',
      notes: '',
    });
    setContactFormError('');
  };

  const handleChangeContactField = (field, value) => {
    setContactFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSaveContact = async (jobId) => {
    const validation = validateContactInput({
      name: contactFormData.name,
      profileUrl: contactFormData.profileUrl,
      jobId,
      existingContacts: contacts,
      currentContactId: editingContactId,
    });

    if (!validation.valid) {
      setContactFormError(validation.error);
      return;
    }

    if (editingContactId) {
      const existing = contacts.find((c) => c.id === editingContactId);
      if (!existing) return;

      const updated = updateContactRecord(existing, {
        name: validation.data.cleanName,
        role: contactFormData.role,
        profileUrl: validation.data.cleanUrl,
        status: contactFormData.status,
        notes: contactFormData.notes,
      });

      const updatedList = contacts.map((c) => (c.id === editingContactId ? updated : c));
      const storageResult = await saveToChromeStorage({ referralContacts: updatedList });
      if (!storageResult.success) {
        const errMsg = storageResult.error || 'Failed to save contact to storage.';
        setContactFormError(errMsg);
        triggerToast(errMsg);
        return;
      }

      setContacts(updatedList);
      triggerToast('Contact updated successfully!');
    } else {
      const newContact = createContactRecord({
        jobId,
        name: validation.data.cleanName,
        role: contactFormData.role,
        profileUrl: validation.data.cleanUrl,
        status: contactFormData.status,
        notes: contactFormData.notes,
      });

      const updatedList = [newContact, ...contacts];
      const storageResult = await saveToChromeStorage({ referralContacts: updatedList });
      if (!storageResult.success) {
        const errMsg = storageResult.error || 'Failed to save contact to storage.';
        setContactFormError(errMsg);
        triggerToast(errMsg);
        return;
      }

      setContacts(updatedList);
      triggerToast('Referral contact added!');
    }

    handleCancelContactForm();
  };

  const handleDeleteContact = async (contactId) => {
    const updated = removeContactById(contacts, contactId);
    const storageResult = await saveToChromeStorage({ referralContacts: updated });
    if (!storageResult.success) {
      triggerToast(`Could not delete contact: ${storageResult.error || 'Storage error.'}`);
      return;
    }

    setContacts(updated);
    if (editingContactId === contactId) {
      handleCancelContactForm();
    }
    triggerToast('Contact deleted.');
  };

  const handleQuickStatusChange = async (contactId, newStatus) => {
    const existing = contacts.find((c) => c.id === contactId);
    if (!existing) return;

    const updated = updateContactRecord(existing, { status: newStatus });
    const updatedList = contacts.map((c) => (c.id === contactId ? updated : c));
    const storageResult = await saveToChromeStorage({ referralContacts: updatedList });
    if (!storageResult.success) {
      triggerToast(`Could not update status: ${storageResult.error || 'Storage error.'}`);
      return;
    }

    setContacts(updatedList);
    triggerToast(`Status updated: "${newStatus}"`);
  };

  // Launch LinkedIn People Search for 1st & 2nd degree connections at the company
  const handleSearchCompanyConnections = (companyName) => {
    const searchUrl = buildPeopleSearchUrl(companyName);
    if (!searchUrl) {
      triggerToast('Company name is missing or unspecified for this job.');
      return;
    }
    if (typeof chrome !== 'undefined' && chrome.tabs) {
      chrome.tabs.create({ url: searchUrl });
    } else {
      window.open(searchUrl, '_blank');
    }
  };

  // Open canonical job URL in new tab
  const handleOpenJobUrl = (url) => {
    if (!url) return;
    if (typeof chrome !== 'undefined' && chrome.tabs) {
      chrome.tabs.create({ url });
    } else {
      window.open(url, '_blank');
    }
  };

  // Copy referral message draft
  const handleCopyReferralDraft = async (text) => {
    if (!text) {
      triggerToast('Referral draft is unavailable without a valid company name.');
      return;
    }

    const result = await copyTextToClipboard(text);
    if (!result.success) {
      setCopiedDraft(false);
      triggerToast(result.error || 'Failed to copy draft to clipboard.');
      return;
    }

    setCopiedDraft(true);
    triggerToast('Outreach draft copied to clipboard!');
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = setTimeout(() => {
      setCopiedDraft(false);
      copyTimerRef.current = null;
    }, 2000);
  };

  const hasValidDetectedCompany = Boolean(
    detectedJob && isValidCompanyName(detectedJob.company)
  );
  const referralDraftTemplate = buildReferralDraft(detectedJob);

  return (
    <div className="rr-container">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="rr-toast-banner">
          <span className="rr-toast-dot" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header */}
      <header className="rr-header">
        <div className="rr-header-left">
          <div className="rr-logo-badge">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#ffffff"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="6" cy="6" r="3" />
              <circle cx="18" cy="18" r="3" />
              <path d="M9 6h4a4 4 0 0 1 4 4v4" />
            </svg>
          </div>
          <div>
            <div className="rr-brand-title-row">
              <h1 className="rr-title">ReferralRoute</h1>
              <span className="rr-platform-badge">LinkedIn</span>
            </div>
            <p className="rr-tagline">Job Capture & Referral Workflow</p>
          </div>
        </div>

        <div className="rr-header-right">
          <button
            onClick={scanActiveTab}
            title="Scan active LinkedIn tab"
            className="rr-refresh-btn"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={scanStatus === 'SCANNING' ? 'rr-spinning-icon' : ''}
            >
              <polyline points="23 4 23 10 17 10" />
              <polyline points="1 20 1 14 7 14" />
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
            </svg>
            <span className="rr-refresh-text">Scan</span>
          </button>
        </div>
      </header>

      {/* Main Content View */}
      <main className="rr-main">
        {activeTab === 'capture' && (
          <CaptureTab
            scanStatus={scanStatus}
            detectedJob={detectedJob}
            errorMessage={errorMessage}
            isCurrentJobSaved={isCurrentJobSaved}
            hasValidDetectedCompany={hasValidDetectedCompany}
            referralDraftTemplate={referralDraftTemplate}
            showFullDescription={showFullDescription}
            onToggleDescription={() => setShowFullDescription((p) => !p)}
            showArchInfo={showArchInfo}
            onToggleArchInfo={() => setShowArchInfo((p) => !p)}
            copiedDraft={copiedDraft}
            onRetryScan={scanActiveTab}
            onToggleSaveJob={handleToggleSaveJob}
            onSearchCompanyConnections={handleSearchCompanyConnections}
            onOpenJobUrl={handleOpenJobUrl}
            onCopyReferralDraft={handleCopyReferralDraft}
          />
        )}

        {activeTab === 'pipeline' && (
          <PipelineTab
            savedJobs={savedJobs}
            contacts={contacts}
            selectedJobId={selectedJobId}
            onSelectJob={setSelectedJobId}
            onBackFromJob={() => {
              setSelectedJobId(null);
              handleCancelContactForm();
            }}
            onRemoveFromPipeline={handleRemoveFromPipeline}
            onSearchCompanyConnections={handleSearchCompanyConnections}
            onOpenJobUrl={handleOpenJobUrl}
            isAddingContact={isAddingContact}
            editingContactId={editingContactId}
            contactFormData={contactFormData}
            contactFormError={contactFormError}
            onStartAddContact={handleStartAddContact}
            onStartEditContact={handleStartEditContact}
            onCancelContactForm={handleCancelContactForm}
            onChangeContactField={handleChangeContactField}
            onSaveContact={handleSaveContact}
            onDeleteContact={handleDeleteContact}
            onQuickStatusChange={handleQuickStatusChange}
          />
        )}

        {activeTab === 'referrals' && (
          <ReferralsTab
            contacts={contacts}
            savedJobs={savedJobs}
            detectedJob={detectedJob}
            hasValidDetectedCompany={hasValidDetectedCompany}
            onSearchCompanyConnections={handleSearchCompanyConnections}
          />
        )}

        {activeTab === 'settings' && <SettingsTab />}
      </main>

      <BottomNavigation
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        savedJobsCount={savedJobs.length}
        contactsCount={contacts.length}
      />
    </div>
  );
}
