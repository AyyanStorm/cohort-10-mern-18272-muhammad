import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Link } from 'react-router-dom';

import { getAccessLog } from '../api/admin.js';
import { exportNotes, importNotes } from '../api/notes.js';
import { resendVerificationRequest } from '../api/auth.js';
import Modal from '../components/Modal.jsx';
import AppearanceCard from '../components/AppearanceCard.jsx';
import TwoFactorCard from '../components/TwoFactorCard.jsx';
import NotificationBell from '../components/NotificationBell.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { formatDate } from '../utils/format.js';
import { getStoredTheme, resolveTheme, setThemeChoice } from '../utils/theme.js';
import { ROLE_LABELS } from '../utils/permissions.js';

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
 * Name/email form shown inside the Account details dialog. Remounted whenever
 * the stored user changes, so the inputs show the canonical server values.
 */
function AccountDetailsForm({ user, onSave, onClose }) {
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setErrors({});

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
      toast.success(
        payload.email ? 'Details saved. Other sessions were signed out.' : 'Details saved',
      );
      onClose?.();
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
    <form onSubmit={handleSubmit} noValidate>
      <label htmlFor="profile-name">Name</label>
      <input
        id="profile-name"
        name="name"
        maxLength={100}
        autoComplete="name"
        value={name}
        onChange={(event) => setName(event.target.value)}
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
        onChange={(event) => setEmail(event.target.value)}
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

      <div className="modal-actions profile-dialog__actions">
        <button type="button" className="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </button>
        <button type="submit" disabled={saving}>
          {saving ? 'Saving…' : 'Save details'}
        </button>
      </div>
    </form>
  );
}

function ChangePasswordForm({ onSave, onClose }) {
  const [passwords, setPasswords] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  function updateField(event) {
    const { name: field, value } = event.target;
    setPasswords((current) => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setErrors({});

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
      toast.success('Password changed. Other sessions were signed out.');
      onClose?.();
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

      <div className="modal-actions profile-dialog__actions">
        <button type="button" className="ghost" onClick={onClose} disabled={saving}>
          Cancel
        </button>
        <button type="submit" disabled={saving}>
          {saving ? 'Changing…' : 'Update password'}
        </button>
      </div>
    </form>
  );
}

function LockIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="10" width="16" height="10" rx="2.5" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      <circle cx="12" cy="15" r="1.2" fill="currentColor" stroke="none" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 5l7 7-7 7" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function UserIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20a8 8 0 0 1 16 0" />
    </svg>
  );
}

function ProfileOption({ icon, label, title, hint, onOpen }) {
  return (
    <button
      type="button"
      className="profile-option"
      aria-label={label || title}
      aria-haspopup="dialog"
      onClick={onOpen}
    >
      <span className="profile-option__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="profile-option__copy">
        <span className="profile-option__title">{title}</span>
        <span className="profile-option__hint">{hint}</span>
      </span>
      <span className="profile-option__chevron" aria-hidden="true">
        <ChevronRightIcon />
      </span>
    </button>
  );
}

function AccountOption({ onOpen }) {
  return (
    <ProfileOption
      icon={<UserIcon />}
      label="Account details"
      title="Account details"
      hint="Update your name or email address."
      onOpen={onOpen}
    />
  );
}

function PasswordOption({ onOpen }) {
  return (
    <ProfileOption
      icon={<LockIcon />}
      label="Change password"
      title="Change password"
      hint="Update your password and sign out other sessions."
      onOpen={onOpen}
    />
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
  const [isInking, setIsInking] = useState(false);
  const trackRef = useRef(null);

  function replayStretch() {
    const track = trackRef.current;
    if (!track) return;
    track.classList.remove('theme-switch__track--stretch');
    // Reading offsetWidth forces a reflow so rapid toggles restart the CSS animation.
    void track.offsetWidth;
    track.classList.add('theme-switch__track--stretch');
  }

  function handleToggle(event) {
    // While the ink is still emitting the switch stays visible but inert.
    if (isInking) return;
    const next = isDark ? 'light' : 'dark';
    const rect = event.currentTarget.getBoundingClientRect();
    if (next === 'dark') {
      setIsInking(true);
      setThemeChoice(next, {
        animateDark: true,
        keepOriginClear: true,
        origin: { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 },
        onComplete: () => setIsInking(false),
      });
    } else {
      setThemeChoice(next);
    }
    setIsDark(next === 'dark');
    replayStretch();
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="Dark mode"
      aria-disabled={isInking || undefined}
      title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className="theme-switch"
      onClick={handleToggle}
    >
      <span
        className="theme-switch__track"
        aria-hidden="true"
        ref={trackRef}
        onAnimationEnd={(event) => {
          if (event.animationName === 'theme-switch-stretch') {
            event.currentTarget.classList.remove('theme-switch__track--stretch');
          }
        }}
      >
        <span className="theme-switch__icon theme-switch__icon--moon">
          <MoonIcon />
        </span>
        <span className="theme-switch__knob">
          <span className="theme-switch__knob-core" />
        </span>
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
          Back up all notes as a JSON file, or restore a MemoSpace export.
        </p>
      </div>
      <div className="profile-data-actions">
        <button type="button" className="ghost" onClick={handleExport} disabled={exporting}>
          {exporting ? 'Preparing your export…' : 'Export'}
        </button>
        <Link to="/data" className="ghost">Import center</Link>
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


function AccessLogCard() {
  const [entries, setEntries] = useState([]);
  const [state, setState] = useState('loading');
  useEffect(() => {
    let active = true;
    getAccessLog()
      .then((res) => { if (active) { setEntries(res.entries || []); setState('ready'); } })
      .catch(() => { if (active) setState('error'); });
    return () => { active = false; };
  }, []);
  return (
    <section className="card profile-card profile-card--access-log" aria-labelledby="access-log-heading">
      <h2 id="access-log-heading">Access log</h2>
      <p className="muted">Times an administrator was granted temporary support access to your notes.</p>
      {state === 'loading' && <p className="muted">Loading access log…</p>}
      {state === 'error' && <p className="alert" role="alert">Could not load your access log.</p>}
      {state === 'ready' && entries.length === 0 && <p className="muted">No support access has been granted on your account.</p>}
      {state === 'ready' && entries.length > 0 && (
        <ul className="access-log-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <strong>{new Date(entry.date).toLocaleString()}</strong>
              <span>Admin role: {ROLE_LABELS[entry.adminRole] || entry.adminRole}</span>
              <span className="muted">Reason: {entry.reason}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Profile() {
  const { user, updatePreferences, updateProfile } = useAuth();
  const [savingPreference, setSavingPreference] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [resending, setResending] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);

  async function handleResendVerification() {
    if (!user?.email || resending) return;
    setResending(true);
    try {
      await resendVerificationRequest(user.email);
      setVerificationSent(true);
      toast.success('If your email needs verification, a new link is on its way.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not resend the verification email'));
    } finally {
      setResending(false);
    }
  }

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
    <main id="main-content" className="shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Profile</p>
          <h1>
            Your <em className="heading-accent">account</em>
            {user?.role && user.role !== 'user' && <span className="role-badge">{ROLE_LABELS[user.role] || user.role}</span>}
          </h1>
        </div>
        <div className="profile-header-actions">
          <WorkspaceSwitcher variant="compact" />
          <NotificationBell />
          <ThemeToggle />
          <Link className="ghost button-link" to="/">
            Back to notes
          </Link>
        </div>
      </header>

      <div className="profile-grid">
        <section className="profile-identity" aria-label="Account identity">
          <div className="profile-identity__avatar" aria-hidden="true">
            {user?.avatar_url ? (
              <img src={user.avatar_url} alt="" referrerPolicy="no-referrer" />
            ) : (
              (user?.name || user?.email || 'M').trim().charAt(0).toUpperCase()
            )}
          </div>
          <div className="profile-identity__copy">
            <strong>{user?.name || 'MemoSpace user'}</strong>
            <span className="muted">{user?.email}</span>
            <span className="profile-identity__meta">
              {user?.auth_provider
                ? `Signed in with ${user.auth_provider.charAt(0).toUpperCase()}${user.auth_provider.slice(1)}`
                : 'Email & password'}
              {' · '}
              {user?.email_verified === false ? 'Email not verified' : 'Email verified'}
            </span>
          </div>
          {user?.email_verified === false && (
            <button
              type="button"
              className="ghost"
              onClick={handleResendVerification}
              disabled={resending || verificationSent}
            >
              {resending
                ? 'Sending…'
                : verificationSent
                  ? 'Verification email sent'
                  : 'Resend verification'}
            </button>
          )}
        </section>
        <AccountOption onOpen={() => setAccountOpen(true)} />
        <PasswordOption onOpen={() => setPasswordOpen(true)} />
        <TwoFactorCard />
        <AppearanceCard key={user?.id ?? 'guest'} userId={user?.id ?? null} />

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
            <p className="muted">
              Suggest tags and a folder for new notes. Off means nothing is analysed.
            </p>
          </div>
        </section>

        <ExportImportCard />
        <AccessLogCard />
      </div>

      <Modal
        open={accountOpen}
        titleId="account-details-dialog-title"
        onClose={() => setAccountOpen(false)}
        initialFocusSelector="#profile-name"
        className="profile-dialog"
      >
        <div className="profile-dialog__header">
          <div>
            <h2 id="account-details-dialog-title">Account details {user?.role && user.role !== 'user' && <span className="role-badge">{ROLE_LABELS[user.role] || user.role}</span>}</h2>
            <p className="muted">
              Joined {formatDate(user?.created_at) || '—'}. Changing your email signs out your
              other sessions.
            </p>
          </div>
          <button
            type="button"
            className="profile-dialog__close"
            aria-label="Close account details dialog"
            onClick={() => setAccountOpen(false)}
          >
            <CloseIcon />
          </button>
        </div>
        <AccountDetailsForm
          // Remount when the stored user changes so the inputs refresh after a save.
          key={`${user?.id}:${user?.name}:${user?.email}`}
          user={user}
          onSave={updateProfile}
          onClose={() => setAccountOpen(false)}
        />
      </Modal>

      <Modal
        open={passwordOpen}
        titleId="change-password-dialog-title"
        onClose={() => setPasswordOpen(false)}
        initialFocusSelector="#current-password"
        className="profile-dialog"
      >
        <div className="profile-dialog__header">
          <div>
            <h2 id="change-password-dialog-title">Change password</h2>
            <p className="muted">Your other sessions are signed out when the password changes.</p>
          </div>
          <button
            type="button"
            className="profile-dialog__close"
            aria-label="Close change password dialog"
            onClick={() => setPasswordOpen(false)}
          >
            <CloseIcon />
          </button>
        </div>
        <ChangePasswordForm onSave={updateProfile} onClose={() => setPasswordOpen(false)} />
      </Modal>
    </main>
  );
}
