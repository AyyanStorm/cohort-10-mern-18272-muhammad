import { useState } from 'react';
import toast from 'react-hot-toast';
import { Link, useNavigate } from 'react-router-dom';

import { useAuth } from '../context/AuthContext.jsx';
import { formatDate } from '../utils/format.js';

export default function Profile() {
  const { user, logout, updatePreferences } = useAuth();
  const navigate = useNavigate();
  const [savingPreference, setSavingPreference] = useState(false);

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
          <h1>Your account</h1>
        </div>
        <Link className="ghost button-link" to="/">
          Back to notes
        </Link>
      </header>

      <section className="card profile-card">
        <dl>
          <dt>Name</dt>
          <dd>{user?.name}</dd>
          <dt>Email</dt>
          <dd>{user?.email}</dd>
          <dt>Joined</dt>
          <dd>{formatDate(user?.created_at) || '—'}</dd>
        </dl>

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
    </main>
  );
}
