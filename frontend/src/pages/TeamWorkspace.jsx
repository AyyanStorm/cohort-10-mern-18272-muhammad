import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';

import {
  addWorkspaceMember,
  getWorkspaceOverview,
  removeWorkspaceMember,
  revokeWorkspaceInvite,
  updateWorkspaceMember,
} from '../api/workspaceTeam.js';
import { useWorkspace } from '../context/WorkspaceContext.jsx';
import { getErrorMessage } from '../utils/errors.js';

function formatWhen(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

export default function TeamWorkspace() {
  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?.id;
  const [data, setData] = useState(null);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('viewer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function refresh() {
    if (!workspaceId) return;
    const fresh = await getWorkspaceOverview(workspaceId);
    setData(fresh);
  }

  useEffect(() => {
    if (!workspaceId) return undefined;
    let active = true;
    getWorkspaceOverview(workspaceId)
      .then((fresh) => {
        if (active) {
          setData(fresh);
          setError('');
        }
      })
      .catch((loadError) => {
        if (active) setError(getErrorMessage(loadError, 'Could not load this workspace'));
      });
    return () => {
      active = false;
    };
  }, [workspaceId]);

  async function handleInvite(event) {
    event.preventDefault();
    if (!email.trim() || busy || !workspaceId) return;
    setBusy(true);
    try {
      const result = await addWorkspaceMember(workspaceId, { email: email.trim(), role });
      if (result.type === 'invite') {
        toast.success('Invite link ready — share it with your teammate');
      } else {
        toast.success('Teammate added');
      }
      setEmail('');
      await refresh();
    } catch (inviteError) {
      toast.error(getErrorMessage(inviteError, 'Could not add the member'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRole(memberId, nextRole) {
    if (busy) return;
    setBusy(true);
    try {
      await updateWorkspaceMember(workspaceId, memberId, { role: nextRole });
      await refresh();
    } catch (roleError) {
      toast.error(getErrorMessage(roleError, 'Could not change the role'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove(memberId) {
    if (busy) return;
    setBusy(true);
    try {
      await removeWorkspaceMember(workspaceId, memberId);
      toast.success('Member removed');
      await refresh();
    } catch (removeError) {
      toast.error(getErrorMessage(removeError, 'Could not remove the member'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke(inviteId) {
    if (busy) return;
    setBusy(true);
    try {
      await revokeWorkspaceInvite(workspaceId, inviteId);
      await refresh();
    } catch (revokeError) {
      toast.error(getErrorMessage(revokeError, 'Could not revoke the invite'));
    } finally {
      setBusy(false);
    }
  }

  if (!activeWorkspace) {
    return <main className="page"><p className="muted">Select a workspace first.</p></main>;
  }

  const canManage = ['owner', 'admin'].includes(data?.role || activeWorkspace.role);

  return (
    <main className="page" style={{ maxWidth: '1100px', margin: '0 auto', padding: '28px 20px', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <header style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'flex-start', flexWrap: 'wrap' }}>
        <div>
          <p className="eyebrow">Team workspace</p>
          <h1 style={{ margin: '4px 0' }}>{activeWorkspace.name}</h1>
          <p className="muted" style={{ margin: 0 }}>
            Shared notes, notebooks, boards, members and activity in one place.
          </p>
        </div>
        <Link className="btn btn--ghost" to="/">Back to notes</Link>
      </header>

      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {!data && !error ? <p className="muted">Loading workspace…</p> : null}

      {data ? (
        <>
          {activeWorkspace.type !== 'team' ? (
            <p className="muted">This workspace is {activeWorkspace.type}. Create a workspace with type Team to collaborate with your team.</p>
          ) : null}

          <section style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h2 style={{ margin: 0, fontSize: '18px' }}>Members</h2>
            {canManage ? (
              <form onSubmit={handleInvite} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                <input
                  type="email"
                  aria-label="Teammate email"
                  placeholder="teammate@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  style={{ flex: '1 1 240px' }}
                />
                <select aria-label="Member role" value={role} onChange={(event) => setRole(event.target.value)}>
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                  <option value="admin">Admin</option>
                </select>
                <button type="submit" className="btn btn--primary" disabled={busy || !email.trim()}>Add member</button>
              </form>
            ) : null}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {data.members.map((member) => (
                <div key={member.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '10px' }}>
                  <div>
                    <strong>{member.name}</strong>
                    <div className="muted" style={{ fontSize: '12px' }}>{member.email}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {canManage && member.role !== 'owner' ? (
                      <>
                        <select aria-label={`Role for ${member.name}`} value={member.role} disabled={busy} onChange={(event) => handleRole(member.id, event.target.value)}>
                          <option value="viewer">Viewer</option>
                          <option value="editor">Editor</option>
                          <option value="admin">Admin</option>
                        </select>
                        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleRemove(member.id)}>Remove</button>
                      </>
                    ) : <span className="muted">{member.role}</span>}
                  </div>
                </div>
              ))}
            </div>
            {data.invites?.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <h3 style={{ margin: '6px 0 0', fontSize: '14px' }}>Pending invites</h3>
                {data.invites.map((invite) => (
                  <div key={invite.id} style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
                    <span>{invite.email} · {invite.role} · expires {formatWhen(invite.expiresAt)}</span>
                    {canManage ? <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleRevoke(invite.id)}>Revoke</button> : null}
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
            <section style={{ border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '14px' }}>
              <h2 style={{ margin: '0 0 8px', fontSize: '16px' }}>Shared notes <span className="muted">({data.notes.length})</span></h2>
              {data.notes.length === 0 ? <p className="muted">No notes in this workspace yet.</p> : (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {data.notes.map((note) => (
                    <li key={note.id}>
                      <Link to={`/notes/${note.id}`} style={{ fontWeight: 600 }}>{note.title || 'Untitled note'}</Link>
                      <div className="muted" style={{ fontSize: '12px' }}>{note.author} · {formatWhen(note.updatedAt)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section style={{ border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '14px' }}>
              <h2 style={{ margin: '0 0 8px', fontSize: '16px' }}>Notebooks <span className="muted">({data.folders.length})</span></h2>
              {data.folders.length === 0 ? <p className="muted">No notebooks yet.</p> : (
                <ul style={{ margin: 0, paddingLeft: '18px' }}>
                  {data.folders.map((folder) => <li key={folder.id}>{folder.name}</li>)}
                </ul>
              )}
              <h2 style={{ margin: '14px 0 8px', fontSize: '16px' }}>Boards <span className="muted">({data.projects.length})</span></h2>
              {data.projects.length === 0 ? <p className="muted">No boards yet.</p> : (
                <ul style={{ margin: 0, paddingLeft: '18px' }}>
                  {data.projects.map((project) => <li key={project.id}>{project.name}</li>)}
                </ul>
              )}
            </section>
            <section style={{ border: '1px solid var(--border-subtle)', borderRadius: '12px', padding: '14px' }}>
              <h2 style={{ margin: '0 0 8px', fontSize: '16px' }}>Activity</h2>
              {data.activity.length === 0 ? <p className="muted">No activity recorded yet.</p> : (
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {data.activity.map((item) => (
                    <li key={item.id} style={{ fontSize: '13px' }}>
                      <strong>{item.actor?.name || 'System'}</strong> · {item.action.replaceAll('.', ' ')}
                      <div className="muted" style={{ fontSize: '11px' }}>{formatWhen(item.createdAt)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : null}
    </main>
  );
}
