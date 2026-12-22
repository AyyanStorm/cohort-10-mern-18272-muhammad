import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

import {
  createComment,
  createSnapshot,
  deleteComment,
  listComments,
  listSnapshots,
  restoreSnapshot,
} from '../api/collab.js';
import Modal from './Modal.jsx';
import { useSocket } from '../context/SocketContext.jsx';
import { getErrorMessage } from '../utils/errors.js';

function formatWhen(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}

export default function CollabDialog({ open, onClose, noteId, onRestored }) {
  const { socket } = useSocket();
  const [tab, setTab] = useState('comments');
  const [comments, setComments] = useState([]);
  const [snapshots, setSnapshots] = useState([]);
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState(null);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !noteId) return undefined;
    let active = true;
    Promise.all([listComments(noteId), listSnapshots(noteId)])
      .then(([commentData, snapshotData]) => {
        if (!active) return;
        setComments(commentData.comments || []);
        setSnapshots(snapshotData.snapshots || []);
      })
      .catch((error) => {
        if (active) toast.error(getErrorMessage(error, 'Could not load collaboration data'));
      });
    return () => {
      active = false;
    };
  }, [open, noteId]);

  useEffect(() => {
    if (!open || !noteId) return undefined;
    const reload = async () => {
      try {
        const data = await listComments(noteId);
        setComments(data.comments || []);
      } catch {
        // keep the current list if a background refresh fails
      }
    };
    const onCreated = (payload) => {
      if (Number(payload.noteId) === Number(noteId)) reload();
    };
    socket?.on('comment:created', onCreated);
    socket?.on('comment:deleted', onCreated);
    return () => {
      socket?.off('comment:created', onCreated);
      socket?.off('comment:deleted', onCreated);
    };
  }, [open, noteId, socket]);

  async function refreshComments() {
    const data = await listComments(noteId);
    setComments(data.comments || []);
  }

  async function handleComment() {
    if (!body.trim() || busy) return;
    setBusy(true);
    try {
      await createComment(noteId, { body: body.trim(), parentId: replyTo?.id || null });
      setBody('');
      setReplyTo(null);
      await refreshComments();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not post the comment'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(commentId) {
    if (busy) return;
    setBusy(true);
    try {
      await deleteComment(noteId, commentId);
      await refreshComments();
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not delete the comment'));
    } finally {
      setBusy(false);
    }
  }

  async function handleSnapshot() {
    if (busy) return;
    setBusy(true);
    try {
      const data = await createSnapshot(noteId, { label: label.trim() });
      setSnapshots((items) => [data.snapshot, ...items]);
      setLabel('');
      toast.success('Snapshot saved');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not save the snapshot'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(snapshotId) {
    if (busy) return;
    setBusy(true);
    try {
      const data = await restoreSnapshot(noteId, snapshotId);
      toast.success('Snapshot restored');
      onRestored?.(data.restored);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Could not restore the snapshot'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} titleId="collab-dialog-title" onClose={onClose} className="share-modal">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', minWidth: 'min(620px, 86vw)' }}>
        <h2 id="collab-dialog-title" style={{ margin: 0, fontSize: '18px' }}>
          Collaboration
        </h2>
        <div style={{ display: 'flex', gap: '8px' }}>
          <button type="button" className={tab === 'comments' ? 'btn btn--primary' : 'btn btn--ghost'} onClick={() => setTab('comments')}>
            Comments
          </button>
          <button type="button" className={tab === 'snapshots' ? 'btn btn--primary' : 'btn btn--ghost'} onClick={() => setTab('snapshots')}>
            Snapshots
          </button>
        </div>

        {tab === 'comments' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {replyTo ? (
              <div style={{ fontSize: '13px', opacity: 0.8 }}>
                Replying to {replyTo.author?.name || 'comment'}{' '}
                <button type="button" className="btn btn--ghost" onClick={() => setReplyTo(null)}>
                  Cancel
                </button>
              </div>
            ) : null}
            <div style={{ display: 'flex', gap: '8px' }}>
              <textarea
                aria-label="Comment"
                placeholder="Write a comment… use @email@example.com to mention a collaborator"
                value={body}
                onChange={(event) => setBody(event.target.value)}
                rows={3}
                style={{ flex: 1 }}
              />
              <button type="button" className="btn btn--primary" disabled={busy || !body.trim()} onClick={handleComment}>
                Post
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '40vh', overflowY: 'auto' }}>
              {comments.length === 0 ? <p className="muted" style={{ margin: 0 }}>No comments yet.</p> : null}
              {comments.map((comment) => (
                <div key={comment.id} style={{ border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '10px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                    <strong style={{ fontSize: '13px' }}>{comment.author?.name || 'User'}</strong>
                    <span className="muted" style={{ fontSize: '11px' }}>{formatWhen(comment.createdAt)}</span>
                  </div>
                  <p style={{ margin: '6px 0', whiteSpace: 'pre-wrap' }}>{comment.body}</p>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button type="button" className="btn btn--ghost" onClick={() => setReplyTo(comment)}>Reply</button>
                    <button type="button" className="btn btn--ghost" onClick={() => handleDelete(comment.id)}>Delete</button>
                  </div>
                  {(comment.replies || []).map((reply) => (
                    <div key={reply.id} style={{ margin: '8px 0 0 18px', paddingLeft: '10px', borderLeft: '2px solid var(--border-subtle)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px' }}>
                        <strong style={{ fontSize: '12px' }}>{reply.author?.name || 'User'}</strong>
                        <span className="muted" style={{ fontSize: '11px' }}>{formatWhen(reply.createdAt)}</span>
                      </div>
                      <p style={{ margin: '4px 0', whiteSpace: 'pre-wrap' }}>{reply.body}</p>
                      <button type="button" className="btn btn--ghost" onClick={() => handleDelete(reply.id)}>Delete</button>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <input
                aria-label="Snapshot label"
                placeholder="Snapshot label (optional)"
                value={label}
                maxLength={120}
                onChange={(event) => setLabel(event.target.value)}
                style={{ flex: 1 }}
              />
              <button type="button" className="btn btn--primary" disabled={busy} onClick={handleSnapshot}>
                Save snapshot
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '40vh', overflowY: 'auto' }}>
              {snapshots.length === 0 ? <p className="muted" style={{ margin: 0 }}>No snapshots yet.</p> : null}
              {snapshots.map((snapshot) => (
                <div key={snapshot.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '10px' }}>
                  <div>
                    <strong>{snapshot.label || snapshot.title || 'Snapshot'}</strong>
                    <div className="muted" style={{ fontSize: '12px' }}>
                      {snapshot.authorName || 'User'} · {formatWhen(snapshot.createdAt)}
                    </div>
                  </div>
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleRestore(snapshot.id)}>
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
