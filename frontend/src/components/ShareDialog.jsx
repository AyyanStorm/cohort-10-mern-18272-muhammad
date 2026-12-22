import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import {
  createShareLink,
  exportSharedResource,
  inviteCollaborator,
  listCollaborators,
  listShareActivity,
  listShareLinks,
  revokeCollaborator,
  revokeShareInvite,
  revokeShareLink,
} from '../api/sharing.js';
import Modal from './Modal.jsx';
import { getErrorMessage } from '../utils/errors.js';

function copyText(value) {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(value);
  }
  return Promise.reject(new Error('Clipboard is not available'));
}

async function fetchSharing(resourceType, resourceId) {
  const params = { resourceType, resourceId };
  const [linkData, people, activityData] = await Promise.all([
    listShareLinks(params),
    listCollaborators(params),
    listShareActivity(params),
  ]);
  return {
    links: linkData.links ?? [],
    collaborators: people.collaborators ?? [],
    invites: people.invites ?? [],
    activity: activityData.activity ?? [],
  };
}

export default function ShareDialog({ open, onClose, resourceType = 'note', resourceId }) {
  const [links, setLinks] = useState([]);
  const [collaborators, setCollaborators] = useState([]);
  const [invites, setInvites] = useState([]);
  const [activity, setActivity] = useState([]);
  const [role, setRole] = useState('viewer');
  const [password, setPassword] = useState('');
  const [expiresIn, setExpiresIn] = useState('');
  const [email, setEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('viewer');
  const [createdUrl, setCreatedUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  function applyData(data) {
    setLinks(data.links);
    setCollaborators(data.collaborators);
    setInvites(data.invites);
    setActivity(data.activity);
    setError('');
  }

  async function refresh() {
    setLoading(true);
    try {
      applyData(await fetchSharing(resourceType, resourceId));
    } catch (err) {
      setError(getErrorMessage(err, 'Could not load sharing settings.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    if (!open || !resourceId) return undefined;
    fetchSharing(resourceType, resourceId)
      .then((data) => {
        if (active) applyData(data);
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err, 'Could not load sharing settings.'));
      });
    return () => {
      active = false;
    };
  }, [open, resourceId, resourceType]);

  async function handleCreateLink(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = { resourceType, resourceId, role };
      if (password.trim()) payload.password = password.trim();
      if (expiresIn) payload.expiresAt = new Date(Date.now() + Number(expiresIn) * 3600 * 1000).toISOString();
      const data = await createShareLink(payload);
      setCreatedUrl(data.link.url);
      setPassword('');
      setExpiresIn('');
      toast.success('Share link created');
      await refresh();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not create share link.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleInvite(event) {
    event.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setError('');
    try {
      const data = await inviteCollaborator({ resourceType, resourceId, email: email.trim(), role: inviteRole });
      if (data.type === 'invite') setCreatedUrl(data.invite.url);
      setEmail('');
      toast.success(data.type === 'invite' ? 'Invite created' : 'Collaborator added');
      await refresh();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not add collaborator.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleExport() {
    try {
      const data = await exportSharedResource({ resourceType, resourceId });
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `memospace-shared-${resourceType}-${resourceId}.json`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not export shared item.'));
    }
  }

  async function copy(value) {
    try {
      await copyText(value);
      toast.success('Link copied');
    } catch {
      toast.error('Copy failed — select and copy the link manually.');
    }
  }

  return (
    <Modal open={open} titleId="share-dialog-title" onClose={onClose} initialFocusSelector="#share-email" className="share-modal">
      <div className="modal-header">
        <h2 id="share-dialog-title">Share {resourceType}</h2>
        <button type="button" className="modal-close" onClick={onClose} aria-label="Close sharing dialog">×</button>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {createdUrl && (
        <div className="share-created" role="status">
          <strong>Shareable link ready</strong>
          <div className="share-created__row">
            <code>{createdUrl}</code>
            <button type="button" onClick={() => copy(createdUrl)}>Copy</button>
          </div>
        </div>
      )}
      {loading && <p className="muted">Loading sharing settings…</p>}

      <section className="share-section">
        <h3>Public link</h3>
        <form onSubmit={handleCreateLink} className="share-form">
          <label htmlFor="share-link-role">Access</label>
          <select id="share-link-role" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="viewer">View only</option>
            <option value="editor">Can edit</option>
          </select>
          <label htmlFor="share-link-password">Password (optional)</label>
          <input id="share-link-password" type="password" value={password} minLength={4} maxLength={100} onChange={(e) => setPassword(e.target.value)} placeholder="Leave empty for no password" />
          <label htmlFor="share-link-expiry">Expires in (optional)</label>
          <select id="share-link-expiry" value={expiresIn} onChange={(e) => setExpiresIn(e.target.value)}>
            <option value="">Never</option>
            <option value="1">1 hour</option>
            <option value="24">24 hours</option>
            <option value="168">7 days</option>
          </select>
          <button type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create link'}</button>
        </form>
        {links.length > 0 && (
          <ul className="share-list">
            {links.map((link) => (
              <li key={link.id}>
                <span>{link.role} {link.hasPassword ? '· password' : ''} {link.expiresAt ? `· expires ${new Date(link.expiresAt).toLocaleDateString()}` : ''}</span>
                <button type="button" className="ghost" disabled={busy} onClick={async () => { await revokeShareLink(link.id); await refresh(); }}>Revoke</button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="share-section">
        <h3>Invite people</h3>
        <form onSubmit={handleInvite} className="share-form">
          <label htmlFor="share-email">Email</label>
          <input id="share-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="teammate@example.com" required />
          <label htmlFor="share-invite-role">Role</label>
          <select id="share-invite-role" value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
            <option value="viewer">Viewer</option>
            <option value="editor">Editor</option>
            <option value="admin">Admin</option>
          </select>
          <button type="submit" disabled={busy}>{busy ? 'Sending…' : 'Add collaborator'}</button>
        </form>
        <ul className="share-list">
          {collaborators.map((item) => (
            <li key={`c-${item.id}`}>
              <span>{item.user.name || item.user.email} · {item.role}</span>
              <button type="button" className="ghost" disabled={busy} onClick={async () => { await revokeCollaborator(item.id); await refresh(); }}>Remove</button>
            </li>
          ))}
          {invites.map((invite) => (
            <li key={`i-${invite.id}`}>
              <span>{invite.email} · {invite.role} · pending</span>
              <button type="button" className="ghost" disabled={busy} onClick={async () => { await revokeShareInvite(invite.id); await refresh(); }}>Cancel</button>
            </li>
          ))}
        </ul>
      </section>

      <section className="share-section">
        <div className="share-actions">
          <button type="button" className="ghost" onClick={handleExport}>Export shared copy</button>
        </div>
        {activity.length > 0 && (
          <ul className="share-activity">
            {activity.slice(0, 8).map((item) => (
              <li key={item.id}>{item.action} · {item.actor} · {new Date(item.createdAt).toLocaleString()}</li>
            ))}
          </ul>
        )}
      </section>
    </Modal>
  );
}
