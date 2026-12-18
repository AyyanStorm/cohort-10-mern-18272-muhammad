import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';

import { exportNotes, importNotes } from '../api/notes.js';
import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { formatDate } from '../utils/format.js';
import { getStoredTheme, resolveTheme, setThemeChoice } from '../utils/theme.js';

function errorDetails(err) {
  return {
    code: err?.response?.data?.error?.code,
    message: err?.response?.data?.error?.message || err?.message || '',
  };
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Fixed, user-facing wording for the two API errors this screen owns.
const ERROR_TEXT = {
  EMAIL_IN_USE: 'That email is already in use',
  INVALID_CURRENT_PASSWORD: 'Current password is incorrect',
};

/**
 * Name/email form. Remounted by the parent (key on the stored user) whenever a
 * save changes the user, so the inputs show the canonical server values without
 * needing an effect that copies props into state.
 */
function AccountDetailsForm({ user, onSave, saved, onSaved, onDirty }) {
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrors({});
    onDirty();

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    const clientErrors = {};
    if (!cleanName) clientErrors.name = 'Enter your name.';
    else if (cleanName.length > 100) clientErrors.name = 'Name must be 100 characters or fewer.';
    if (!cleanEmail) clientErrors.email = 'Enter your email address.';
    else if (!EMAIL_PATTERN.test(cleanEmail)) clientErrors.email = 'Enter a valid email address.';
    if (Object.keys(clientErrors).length > 0) {
      setErrors(clientErrors);
      return;
    }

    const payload = {};
    if (cleanName !== (user?.name ?? '').trim()) payload.name = cleanName;
    if (cleanEmail !== (user?.email ?? '').trim().toLowerCase()) payload.email = cleanEmail;

    if (Object.keys(payload).length === 0) {
      setErrors({ general: 'Nothing has changed yet.' });
      return;
    }

    setSaving(true);
    try {
      await onSave(payload);
      onSaved();
      toast.success(
        payload.email ? 'Details saved. Other sessions were signed out.' : 'Details saved',
      );
    } catch (err) {
      const { code, message } = errorDetails(err);
      const fallback = getErrorMessage(err, 'Could not save your details');
      if (ERROR_TEXT[code]) {
        setErrors({ [code === 'EMAIL_IN_USE' ? 'email' : 'general']: ERROR_TEXT[code] });
      } else if (code === 'VALIDATION_ERROR') {
        let field = 'general';
        if (/email/i.test(message)) field = 'email';
        else if (/name/i.test(message)) field = 'name';
        setErrors({ [field]: message || fallback });
      } else {
        setErrors({ general: message || fallback });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card profile-card" aria-labelledby="account-details-heading">
      <h2 id="account-details-heading">Account details</h2>
      <p className="muted">Joined {formatDate(user?.created_at) || '—'}</p>

      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="profile-name">Name</label>
        <input
          id="profile-name"
          name="name"
          maxLength={100}
          autoComplete="name"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            onDirty();
          }}
          required
        />
        {errors.name && (
          <p className="field-error" role="alert">
            {errors.name}
          </p>
        )}

        <label htmlFor="profile-email">Email</label>
        <input
          id="profile-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            onDirty();
          }}
          required
        />
        {errors.email && (
          <p className="field-error" role="alert">
            {errors.email}
          </p>
        )}

        {errors.general && (
          <p className="alert" role="alert">
            {errors.general}
          </p>
        )}

        <button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save details'}
        </button>
        {saved && (
          <p className="saved-note" role="status">
            Saved
          </p>
        )}
      </form>
      <p className="muted">Changing your email signs out your other sessions.</p>
    </section>
  );
}

function ChangePasswordForm({ onSave }) {
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  function updateField(event) {
    const { name: field, value } = event.target;
    setPasswords((current) => ({ ...current, [field]: value }));
    if (saved) setSaved(false);
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setErrors({});
    setSaved(false);

    if (!passwords.current) {
      setErrors({ current: 'Enter your current password.' });
      return;
    }
    if (passwords.next.length < 8) {
      setErrors({ next: 'Choose a password with at least 8 characters.' });
      return;
    }
    if (passwords.next !== passwords.confirm) {
      setErrors({ confirm: 'The two passwords do not match.' });
      return;
    }

    setSaving(true);
    try {
      await onSave({ currentPassword: passwords.current, newPassword: passwords.next });
      setPasswords({ current: '', next: '', confirm: '' });
      setSaved(true);
      toast.success('Password changed. Other sessions were signed out.');
    } catch (err) {
      const { code, message } = errorDetails(err);
      const fallback = getErrorMessage(err, 'Could not change your password');
      if (code === 'INVALID_CURRENT_PASSWORD') {
        setErrors({ current: ERROR_TEXT.INVALID_CURRENT_PASSWORD });
      } else if (code === 'VALIDATION_ERROR') {
        const field = /currentPassword/i.test(message) ? 'current' : 'next';
        setErrors({ [field]: message || fallback });
      } else {
        setErrors({ general: message || fallback });
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card profile-card" aria-labelledby="change-password-heading">
      <h2 id="change-password-heading">Change password</h2>
      <p className="muted">Your other sessions are signed out when the password changes.</p>

      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="current-password">Current password</label>
        <input
          id="current-password"
          name="current"
          type="password"
          autoComplete="current-password"
          value={passwords.current}
          onChange={updateField}
          required
        />
        {errors.current && (
          <p className="field-error" role="alert">
            {errors.current}
          </p>
        )}

        <label htmlFor="new-password">New password</label>
        <input
          id="new-password"
          name="next"
          type="password"
          autoComplete="new-password"
          value={passwords.next}
          onChange={updateField}
          required
        />
        {errors.next && (
          <p className="field-error" role="alert">
            {errors.next}
          </p>
        )}

        <label htmlFor="confirm-password">Confirm new password</label>
        <input
          id="confirm-password"
          name="confirm"
          type="password"
          autoComplete="new-password"
          value={passwords.confirm}
          onChange={updateField}
          required
        />
        {errors.confirm && (
          <p className="field-error" role="alert">
            {errors.confirm}
          </p>
        )}

        {errors.general && (
          <p className="alert" role="alert">
            {errors.general}
          </p>
        )}

        <button type="submit" disabled={saving}>
          {saving ? 'Changing…' : 'Change password'}
        </button>
        {saved && (
          <p className="saved-note" role="status">
            Saved
          </p>
        )}
      </form>
    </section>
  );
}

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <circle cx="12" cy="12" r="4.2" fill="currentColor" />
      <g stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8" />
      </g>
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path
        d="M20.2 14.2A8.5 8.5 0 0 1 9.8 3.8 8.5 8.5 0 1 0 20.2 14.2Z"
        fill="currentColor"
      />
    </svg>
  );
}

function ThemeToggle() {
  // The stored choice may be 'system'; resolve it to the theme actually on screen
  // so the switch starts in the right position. Toggling writes an explicit choice.
  const [isDark, setIsDark] = useState(() => resolveTheme(getStoredTheme()) === 'dark');

  function handleToggle() {
    const next = isDark ? 'light' : 'dark';
    setThemeChoice(next);
    setIsDark(next === 'dark');
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="Dark mode"
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="theme-switch"
      onClick={handleToggle}
    >
      <span className="theme-switch__track" aria-hidden="true">
        <span className="theme-switch__icon theme-switch__icon--moon">
          <MoonIcon />
        </span>
        <span className="theme-switch__knob" />
        <span className="theme-switch__icon theme-switch__icon--sun">
          <SunIcon />
        </span>
      </span>
    </button>
  );
}

function ExportImportCard() {
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef(null);

  async function handleExport() {
    if (exporting) return;
    setExporting(true);
    try {
      // GET /api/notes/export with the session cookie; the response is a Blob
      // that becomes a one-shot object URL for the download link.
      const { blob, filename } = await exportNotes();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success('Notes exported');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not export your notes'));
    } finally {
      setExporting(false);
    }
  }

  async function handleImport(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setImporting(true);
    try {
      const summary = await importNotes(file);
      toast.success(`Imported ${summary.imported}, skipped ${summary.skipped}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not import that file'));
    } finally {
      setImporting(false);
    }
  }

  return (
    <section className="card profile-card profile-card--data" aria-labelledby="export-import-heading">
      <div>
        <h2 id="export-import-heading">Export &amp; import</h2>
        <p className="muted profile-card__hint">
          Download a JSON backup of all your notes, or import notes from a MemoSpace export file.
        </p>
      </div>
      <div className="profile-data-actions">
        <button type="button" className="ghost" onClick={handleExport} disabled={exporting}>
          {exporting ? 'Preparing your export…' : 'Export'}
        </button>
        <button
          type="button"
          className="ghost"
          onClick={() => fileInputRef.current?.click()}
          disabled={importing}
        >
          {importing ? 'Importing…' : 'Import'}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          onChange={handleImport}
          className="visually-hidden"
          aria-label="Import notes file"
        />
      </div>
    </section>
  );
}

export default function Profile() {
  const { user, updatePreferences, updateProfile } = useAuth();
  const [savingPreference, setSavingPreference] = useState(false);
  // Lives on the page, not the form: saving a name/email remounts the form
  // (keyed on the stored user), which would wipe a local confirmation.
  const [accountSaved, setAccountSaved] = useState(false);

  async function handleAiToggle(event) {
    const enabled = event.target.checked;
    setSavingPreference(true);
    try {
      await updatePreferences({ aiSuggestionsEnabled: enabled });
      toast.success(enabled ? 'AI suggestions on' : 'AI suggestions off');
    } catch {
      toast.error('Could not save that preference');
    } finally {
      setSavingPreference(false);
    }
  }

  return (
    <main className="shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Profile</p>
          <h1>
            Your <em className="heading-accent">account</em>
          </h1>
        </div>
        <div className="profile-header-actions">
          <ThemeToggle />
          <Link className="ghost button-link" to="/">
            Back to notes
          </Link>
        </div>
      </header>

      <div className="profile-grid">
        <AccountDetailsForm
          key={`${user?.id}:${user?.name}:${user?.email}`}
          user={user}
          onSave={updateProfile}
          saved={accountSaved}
          onSaved={() => setAccountSaved(true)}
          onDirty={() => setAccountSaved(false)}
        />
        <ChangePasswordForm onSave={updateProfile} />

        <section className="card profile-card profile-card--preferences">
          <div className="preference">
            <label htmlFor="ai-suggestions-toggle">
              <input
                id="ai-suggestions-toggle"
                type="checkbox"
                checked={user?.aiSuggestionsEnabled ?? true}
                onChange={handleAiToggle}
                disabled={savingPreference}
              />
              AI suggestions
            </label>
            <p className="muted">Suggest tags and a folder for new notes. Off means nothing is analysed.</p>
          </div>
        </section>

        <ExportImportCard />
      </div>
    </main>
  );
}
