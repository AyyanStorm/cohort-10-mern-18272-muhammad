import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';

import { createInboxItem, uploadInboxFile } from '../api/inbox.js';
import {
  CheckSquareIcon,
  FileTextIcon,
  InboxIcon,
  LightbulbIcon,
  LinkIcon,
  PaperclipIcon,
} from './Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';

const ACCEPT =
  '.pdf,.docx,.xlsx,.pptx,.zip,.txt,.csv,.md,.json,.mp3,.m4a,.mp4,image/jpeg,image/png,image/webp';

const KINDS = [
  { id: 'note', label: 'Note', icon: FileTextIcon, submitLabel: 'Add note to inbox' },
  { id: 'task', label: 'Task', icon: CheckSquareIcon, submitLabel: 'Add task to inbox' },
  { id: 'link', label: 'Link', icon: LinkIcon, submitLabel: 'Save link to inbox' },
  { id: 'idea', label: 'Idea', icon: LightbulbIcon, submitLabel: 'Add idea to inbox' },
  { id: 'file', label: 'File', icon: PaperclipIcon, submitLabel: 'Upload file to inbox' },
];

const TITLE_PLACEHOLDERS = {
  note: 'Note title',
  task: 'What needs doing?',
  link: 'Link label (optional)',
  idea: 'Idea title (optional)',
  file: 'File label (optional)',
};

export default function InboxComposer({ autoFocus = false, onCreated }) {
  const [kind, setKind] = useState('note');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [url, setUrl] = useState('');
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const titleRef = useRef(null);
  const contentRef = useRef(null);
  const urlRef = useRef(null);
  const fileRef = useRef(null);

  useEffect(() => {
    if (!autoFocus) return;
    titleRef.current?.focus();
  }, [autoFocus]);

  function switchKind(nextKind) {
    setKind(nextKind);
    setError('');
    setFile(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  function resetComposer() {
    setTitle('');
    setContent('');
    setUrl('');
    setFile(null);
    if (fileRef.current) fileRef.current.value = '';
    setError('');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const cleanTitle = title.trim();
    const cleanContent = content.trim();
    const cleanUrl = url.trim();

    if (kind === 'task' && !cleanTitle) {
      setError('Give the task a title first.');
      return;
    }
    if (kind === 'link' && !/^https?:\/\/\S+$/i.test(cleanUrl)) {
      setError('Enter a full http:// or https:// URL.');
      return;
    }
    if (kind === 'note' && !cleanTitle && !cleanContent) {
      setError('Add a title or some text to capture this note.');
      return;
    }
    if (kind === 'idea' && !cleanContent && !cleanTitle) {
      setError('Write down the idea so it is safe in your inbox.');
      return;
    }
    if (kind === 'file' && !file) {
      setError('Choose a file to upload first.');
      return;
    }
    if (kind === 'file' && file.size > 15 * 1024 * 1024) {
      setError('Files can be at most 15 MB.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      let created;
      if (kind === 'file') {
        created = await uploadInboxFile(file, cleanTitle);
      } else if (kind === 'link') {
        created = await createInboxItem({
          type: 'link',
          title: cleanTitle,
          url: cleanUrl,
          content: cleanContent,
        });
      } else {
        created = await createInboxItem({
          type: kind,
          title: cleanTitle,
          content: cleanContent,
        });
      }
      toast.success('Captured to inbox');
      setStatusMessage(`Captured in inbox: ${created?.title || kind}`);
      onCreated?.(created);
      resetComposer();
      if (kind !== 'file') titleRef.current?.focus();
    } catch (err) {
      setError(getErrorMessage(err, 'Could not capture this item right now.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card inbox-composer" aria-label="Capture to inbox">
      <div className="inbox-composer__head">
        <span className="inbox-composer__mark" aria-hidden="true">
          <InboxIcon size={20} />
        </span>
        <div>
          <p className="eyebrow">Universal inbox</p>
          <h2>Capture first, organize later</h2>
          <p className="muted">
            Drop notes, tasks, links, ideas or files here before deciding where they belong.
          </p>
        </div>
      </div>

      <div className="inbox-composer__tabs" role="tablist" aria-label="Capture type">
        {KINDS.map((item) => {
          const Icon = item.icon;
          const selected = item.id === kind;
          return (
            <button
              key={item.id}
              id={`inbox-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="inbox-capture-panel"
              tabIndex={selected ? 0 : -1}
              className={`inbox-composer__tab${selected ? ' inbox-composer__tab--active' : ''}`}
              onClick={() => switchKind(item.id)}
              onKeyDown={(keyEvent) => {
                if (keyEvent.key !== 'ArrowRight' && keyEvent.key !== 'ArrowLeft') return;
                keyEvent.preventDefault();
                const currentIndex = KINDS.findIndex((entry) => entry.id === kind);
                const direction = keyEvent.key === 'ArrowRight' ? 1 : -1;
                const next = KINDS[(currentIndex + direction + KINDS.length) % KINDS.length];
                switchKind(next.id);
                document.getElementById(`inbox-tab-${next.id}`)?.focus();
              }}
            >
              <Icon size={16} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <form
        id="inbox-capture-panel"
        className="inbox-composer__form"
        role="tabpanel"
        aria-labelledby={`inbox-tab-${kind}`}
        onSubmit={handleSubmit}
        noValidate
      >
        {kind === 'link' && (
          <div className="inbox-composer__field">
            <label htmlFor="inbox-capture-url">URL</label>
            <input
              ref={urlRef}
              id="inbox-capture-url"
              name="url"
              type="url"
              inputMode="url"
              value={url}
              placeholder="https://example.com/article"
              onChange={(event) => {
                setUrl(event.target.value);
                if (error) setError('');
              }}
              required
            />
          </div>
        )}

        {kind === 'file' ? (
          <div className="inbox-composer__field">
            <label htmlFor="inbox-capture-file">File</label>
            <input
              ref={fileRef}
              id="inbox-capture-file"
              name="file"
              type="file"
              accept={ACCEPT}
              onChange={(event) => {
                setFile(event.target.files?.[0] ?? null);
                if (error) setError('');
              }}
              required
            />
            <p className="muted inbox-composer__hint">
              PDF, Office, text, audio, video or images — up to 15 MB. Save it as a note later to
              attach it permanently.
            </p>
          </div>
        ) : null}

        <div className="inbox-composer__field">
          <label htmlFor="inbox-capture-title">
            {kind === 'idea' || kind === 'link' || kind === 'file' ? 'Label' : 'Title'}
            {(kind === 'idea' || kind === 'link' || kind === 'file') && (
              <span className="muted"> (optional)</span>
            )}
          </label>
          <input
            ref={titleRef}
            id="inbox-capture-title"
            name="title"
            type="text"
            value={title}
            maxLength={255}
            placeholder={TITLE_PLACEHOLDERS[kind]}
            onChange={(event) => {
              setTitle(event.target.value);
              if (error) setError('');
            }}
            required={kind === 'task'}
          />
        </div>

        {kind !== 'file' && (
          <div className="inbox-composer__field">
            <label htmlFor="inbox-capture-content">
              {kind === 'note'
                ? 'Text'
                : kind === 'task'
                  ? 'Details'
                  : kind === 'link'
                    ? 'Note about this link'
                    : 'Idea'}
              <span className="muted"> (optional)</span>
            </label>
            <textarea
              ref={contentRef}
              id="inbox-capture-content"
              name="content"
              rows={kind === 'idea' ? 4 : 3}
              value={content}
              maxLength={10000}
              placeholder={
                kind === 'idea'
                  ? 'Write the thought before it slips away…'
                  : kind === 'link'
                    ? 'Why is this worth keeping?'
                    : kind === 'task'
                      ? 'Any context you want to remember…'
                      : 'Paste or write the note text…'
              }
              onChange={(event) => {
                setContent(event.target.value);
                if (error) setError('');
              }}
              required={kind === 'note' || kind === 'idea'}
            />
          </div>
        )}

        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}

        <div className="inbox-composer__actions">
          <p className="muted inbox-composer__status" role="status" aria-live="polite">
            {statusMessage}
          </p>
          <button type="submit" disabled={saving}>
            {saving ? 'Capturing…' : KINDS.find((item) => item.id === kind)?.submitLabel}
          </button>
        </div>
      </form>
    </section>
  );
}
