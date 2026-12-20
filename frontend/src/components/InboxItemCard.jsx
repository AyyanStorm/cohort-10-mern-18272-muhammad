import { useState } from 'react';

import { inboxFileUrl } from '../api/inbox.js';
import { getErrorMessage } from '../utils/errors.js';
import { formatDate } from '../utils/format.js';
import {
  CheckSquareIcon,
  DownloadIcon,
  FileTextIcon,
  InboxIcon,
  LightbulbIcon,
  LinkIcon,
  PaperclipIcon,
  PencilIcon,
  TrashIcon,
} from './Icons.jsx';

export const INBOX_TYPE_LABELS = {
  note: 'Note',
  task: 'Task',
  link: 'Link',
  idea: 'Idea',
  file: 'File',
};

function TypeIcon({ type, size = 15 }) {
  if (type === 'task') return <CheckSquareIcon size={size} />;
  if (type === 'link') return <LinkIcon size={size} />;
  if (type === 'idea') return <LightbulbIcon size={size} />;
  if (type === 'file') return <PaperclipIcon size={size} />;
  if (type === 'note') return <FileTextIcon size={size} />;
  return <InboxIcon size={size} />;
}

function formatSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function displayTitle(item) {
  if (item.title) return item.title;
  if (item.type === 'link') return item.url;
  if (item.type === 'file') return item.fileName || 'Uploaded file';
  const firstLine = String(item.content || '').split(/\r?\n/)[0]?.trim();
  if (firstLine) return firstLine.slice(0, 120);
  return item.type === 'task' ? 'Untitled task' : item.type === 'idea' ? 'Quick idea' : 'Untitled note';
}

/**
 * One Universal Inbox capture card: read, edit pending metadata, organize into a
 * real note/task, download uploaded files, and remove the record.
 */
export default function InboxItemCard({
  item,
  busy = false,
  onOrganize,
  onUpdate,
  onDelete,
  onOpenTarget,
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: '', content: '', url: '' });
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState('');
  const pending = item.status === 'pending';

  function startEditing() {
    setDraft({
      title: item.title || '',
      content: item.content || '',
      url: item.url || '',
    });
    setEditError('');
    setEditing(true);
  }

  async function saveEdit(event) {
    event.preventDefault();
    setSavingEdit(true);
    setEditError('');
    try {
      const payload = { title: draft.title.trim() };
      if (item.type !== 'file') {
        payload.content = draft.content.trim();
        if (item.type === 'link') payload.url = draft.url.trim();
      }
      await onUpdate(item.id, payload);
      setEditing(false);
    } catch (err) {
      setEditError(getErrorMessage(err, 'Could not save these changes.'));
    } finally {
      setSavingEdit(false);
    }
  }

  const title = displayTitle(item);

  return (
    <article
      className={`card inbox-item inbox-item--${item.type}${
        pending ? '' : ' inbox-item--organized'
      }`}
      data-testid="inbox-item"
    >
      <div className="inbox-item__main">
        <div className="inbox-item__meta">
          <span className={`inbox-type inbox-type--${item.type}`}>
            <TypeIcon type={item.type} />
            <span>{INBOX_TYPE_LABELS[item.type] || item.type}</span>
          </span>
          <span className="inbox-item__date">{formatDate(item.createdAt)}</span>
          {!pending && (
            <span className="inbox-item__organized">
              Organized as {item.organizedTarget || 'item'}
            </span>
          )}
        </div>

        {editing ? (
          <form className="inbox-item__edit" onSubmit={saveEdit} noValidate>
            <label htmlFor={`inbox-edit-title-${item.id}`}>Title</label>
            <input
              id={`inbox-edit-title-${item.id}`}
              type="text"
              value={draft.title}
              maxLength={255}
              onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
            />

            {item.type === 'link' && (
              <>
                <label htmlFor={`inbox-edit-url-${item.id}`}>URL</label>
                <input
                  id={`inbox-edit-url-${item.id}`}
                  type="url"
                  value={draft.url}
                  onChange={(event) => setDraft((current) => ({ ...current, url: event.target.value }))}
                />
              </>
            )}

            {item.type !== 'file' && (
              <>
                <label htmlFor={`inbox-edit-content-${item.id}`}>Details</label>
                <textarea
                  id={`inbox-edit-content-${item.id}`}
                  rows={3}
                  value={draft.content}
                  maxLength={10000}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, content: event.target.value }))
                  }
                />
              </>
            )}

            {editError && (
              <p className="field-error" role="alert">
                {editError}
              </p>
            )}

            <div className="inbox-item__edit-actions">
              <button
                type="button"
                className="ghost"
                onClick={() => setEditing(false)}
                disabled={savingEdit}
              >
                Cancel
              </button>
              <button type="submit" disabled={savingEdit}>
                {savingEdit ? 'Saving…' : 'Save changes'}
              </button>
            </div>
          </form>
        ) : (
          <>
            <h3 className="inbox-item__title">{title}</h3>

            {item.type === 'link' && item.url && (
              <a
                className="inbox-item__url"
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {item.url}
              </a>
            )}

            {item.content && (
              <p className="inbox-item__content">{item.content}</p>
            )}

            {item.type === 'file' && (
              <p className="inbox-item__file">
                <PaperclipIcon size={15} />
                <span>
                  {item.fileName || 'File'}
                  {item.fileSize ? ` · ${formatSize(item.fileSize)}` : ''}
                </span>
              </p>
            )}
          </>
        )}
      </div>

      {!editing && (
        <div className="inbox-item__actions">
          {pending ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => onOrganize(item, 'note')}
              >
                Save as note
              </button>
              {item.type !== 'file' && (
                <button
                  type="button"
                  className="ghost"
                  disabled={busy}
                  onClick={() => onOrganize(item, 'task')}
                >
                  Save as task
                </button>
              )}
              {item.hasFile && (
                <a
                  className="ghost button-link inbox-item__download"
                  href={inboxFileUrl(item.id)}
                  download={item.fileName || undefined}
                >
                  <DownloadIcon size={15} />
                  <span>Download</span>
                </a>
              )}
              <button
                type="button"
                className="ghost inbox-item__icon-button"
                aria-label={`Edit ${title}`}
                title="Edit"
                disabled={busy}
                onClick={startEditing}
              >
                <PencilIcon size={15} />
              </button>
              <button
                type="button"
                className="ghost inbox-item__icon-button inbox-item__icon-button--danger"
                aria-label={`Delete ${title}`}
                title="Delete"
                disabled={busy}
                onClick={() => onDelete(item)}
              >
                <TrashIcon size={15} />
              </button>
            </>
          ) : (
            <>
              {item.organizedId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onOpenTarget(item)}
                >
                  {item.organizedTarget === 'task' ? 'Open tasks' : 'Open note'}
                </button>
              )}
              <button
                type="button"
                className="ghost inbox-item__icon-button inbox-item__icon-button--danger"
                aria-label={`Remove ${title}`}
                title="Remove from inbox history"
                disabled={busy}
                onClick={() => onDelete(item)}
              >
                <TrashIcon size={15} />
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}
