import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';

import { useAuth } from '../context/AuthContext.jsx';
import { getErrorMessage } from '../utils/errors.js';
import { formatDate } from '../utils/format.js';
import { THEME_CHOICES, getStoredTheme, setThemeChoice } from '../utils/theme.js';

const THEME_LABELS = { light: 'Light', dark: 'Dark', system: 'System' };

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

function ThemeToggle() {
  const [choice, setChoice] = useState(() => getStoredTheme());

  function handleChange(value) {
    setThemeChoice(value);
    setChoice(value);
  }

  return (
    <section className="card profile-card" aria-labelledby="appearance-heading">
      <div>
        <h2 id="appearance-heading">Appearance</h2>
        <p className="muted">Choose how MemoSpace looks on this device.</p>
      </div>
      <fieldset className="theme-options">
        <legend className="visually-hidden">Theme</legend>
        {THEME_CHOICES.map((value) => (
          <label
            key={value}
            className={`theme-option${choice === value ? ' theme-option--active' : ''}`}
          >
            <input
              type="radio"
              name="theme"
              value={value}
              checked={choice === value}
              onChange={() => handleChange(value)}
            />
            {THEME_LABELS[value]}
          </label>
        ))}
      </fieldset>
    </section>
  );
}

export default function Profile() {
  const { user, logout, updatePreferences, updateProfile } = useAuth();
  const navigate = useNavigate();
  const [savingPreference, setSavingPreference] = useState(false);
  // Lives on the page, not the form: saving a name/email remounts the form
  // (keyed on the stored user), which would wipe a local confirmation.
  const [accountSaved, setAccountSaved] = useState(false);

  async function handleLogout() {
    await logout();
    toast.success('Logged out');
    navigate('/login', { replace: true });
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
    <main className="shell">
      <header className="app-header">
        <div>
          <p className="eyebrow">Profile</p>
          <h1>
            Your <em className="heading-accent">account</em>
          </h1>
        </div>
        <Link className="ghost button-link" to="/">
          Back to notes
        </Link>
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

        <ThemeToggle />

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

          <button type="button" className="danger" onClick={handleLogout}>
            Log out
          </button>
        </section>
      </div>
    </main>
  );
}
