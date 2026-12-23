import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import {
  captureWebClip,
  createCaptureToken,
  deleteClip,
  listCaptureTokens,
  listClips,
  revokeCaptureToken,
  updateClip,
} from '../api/capture.js';
import Logo from '../components/Logo.jsx';
import { FileTextIcon, PlusIcon, TrashIcon } from '../components/Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';

const TYPES = ['', 'page', 'article', 'selection', 'image', 'screenshot', 'url', 'youtube', 'bookmark', 'highlight'];

export default function Clips() {
  const navigate = useNavigate();
  const [clips, setClips] = useState([]);
  const [tokens, setTokens] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [bookmarkedOnly, setBookmarkedOnly] = useState(false);
  const [tokenName, setTokenName] = useState('');
  const [rawToken, setRawToken] = useState('');
  const [highlightText, setHighlightText] = useState('');
  const [busy, setBusy] = useState(false);
  const [clipForm, setClipForm] = useState({ title: '', url: '', type: 'article', destination: 'inbox', text: '' });

  const selected = useMemo(() => clips.find((clip) => clip.id === selectedId) ?? null, [clips, selectedId]);

  const loadClips = useCallback(async (keep = true) => {
    try {
      const list = await listClips({ q: search.trim() || undefined, type: type || undefined, bookmarked: bookmarkedOnly ? 'true' : undefined });
      setClips(list);
      setSelectedId((current) => (keep && list.some((clip) => clip.id === current) ? current : list[0]?.id ?? null));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load clips'));
    }
  }, [search, type, bookmarkedOnly]);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      if (!active) return;
      try { setTokens(await listCaptureTokens()); } catch { /* tokens optional */ }
      await loadClips(false);
    }
    init();
    return () => { active = false; };
  }, [loadClips]);

  async function handleCreateToken(event) {
    event.preventDefault();
    if (!tokenName.trim()) return;
    setBusy(true);
    try {
      const result = await createCaptureToken(tokenName.trim());
      setRawToken(result.rawToken);
      setTokenName('');
      setTokens(await listCaptureTokens());
      toast.success('Capture token created. Copy it now. It will not be shown again.');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not create a token'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeToken(id) {
    try {
      await revokeCaptureToken(id);
      setTokens((current) => current.map((token) => (token.id === id ? { ...token, revokedAt: new Date().toISOString() } : token)));
      toast.success('Token revoked');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not revoke the token'));
    }
  }

  async function handleCapture(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await captureWebClip({
        type: clipForm.type,
        title: clipForm.title.trim(),
        url: clipForm.url.trim(),
        text: clipForm.text,
        destination: clipForm.destination,
        source: 'manual',
      });
      setClipForm({ title: '', url: '', type: 'article', destination: 'inbox', text: '' });
      await loadClips(false);
      setSelectedId(result.clip.id);
      toast.success('Clip saved');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save the clip'));
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleBookmark(clip) {
    try {
      const updated = await updateClip(clip.id, { bookmarked: !clip.bookmarked });
      setClips((current) => current.map((item) => (item.id === clip.id ? updated : item)));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update the bookmark'));
    }
  }

  async function handleAddHighlight(event) {
    event.preventDefault();
    if (!selected || !highlightText.trim()) return;
    try {
      const updated = await updateClip(selected.id, { highlights: [...selected.highlights, highlightText.trim()] });
      setClips((current) => current.map((item) => (item.id === selected.id ? updated : item)));
      setHighlightText('');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not add the highlight'));
    }
  }

  async function handleRemoveHighlight(text) {
    if (!selected) return;
    try {
      const updated = await updateClip(selected.id, { highlights: selected.highlights.filter((item) => item !== text) });
      setClips((current) => current.map((item) => (item.id === selected.id ? updated : item)));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not remove the highlight'));
    }
  }

  async function handleDelete(clip) {
    try {
      await deleteClip(clip.id);
      const next = clips.filter((item) => item.id !== clip.id);
      setClips(next);
      setSelectedId(next[0]?.id ?? null);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the clip'));
    }
  }

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(rawToken);
      toast.success('Token copied');
    } catch {
      toast.error('Select and copy the token manually');
    }
  }

  return (
    <main id="main-content" className="shell shell--dashboard knowledge-shell">
      <header className="app-header projects-header">
        <button type="button" className="menu-btn" onClick={() => navigate('/knowledge')}><FileTextIcon size={18} /><span>Knowledge</span></button>
        <div className="brand"><Logo /><span className="brand__name">Web clips</span></div>
        <div className="header-actions"><button type="button" className="btn btn--ghost" onClick={() => navigate('/files')}>Files</button></div>
      </header>

      <section className="knowledge-card">
        <div className="project-view__toolbar">
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search saved pages, excerpts, highlights…" aria-label="Search clips" />
          <label className="project-view__filter"><span>Type</span>
            <select value={type} onChange={(event) => setType(event.target.value)} aria-label="Filter clips by type">
              {TYPES.map((value) => <option key={value || 'all'} value={value}>{value || 'All types'}</option>)}
            </select>
          </label>
          <label className="documents-merge-check"><input type="checkbox" checked={bookmarkedOnly} onChange={(event) => setBookmarkedOnly(event.target.checked)} /> Bookmarked only</label>
        </div>
      </section>

      <div className="canvas-layout">
        <aside className="knowledge-card canvas-sidebar">
          <h2>Capture tokens</h2>
          <p className="muted">Use a token in the MemoSpace browser extension. Raw tokens are shown once.</p>
          <form className="knowledge-form" onSubmit={handleCreateToken}>
            <input value={tokenName} onChange={(event) => setTokenName(event.target.value)} placeholder="e.g. Work Chrome" maxLength={80} aria-label="Capture token name" />
            <button type="submit" className="btn btn--primary" disabled={busy || !tokenName.trim()}><PlusIcon size={15} /> Create token</button>
          </form>
          {rawToken && (
            <div className="clip-token-box">
              <strong>New token (copy now):</strong>
              <code>{rawToken}</code>
              <button type="button" className="btn btn--ghost" onClick={copyToken}>Copy token</button>
              <button type="button" className="link-btn" onClick={() => setRawToken('')}>Hide</button>
            </div>
          )}
          <ul className="knowledge-collection-list">
            {tokens.map((token) => (
              <li key={token.id} className="clip-token-row">
                <span><strong>{token.name}</strong><small>{token.tokenPrefix}… {token.revokedAt ? '· revoked' : token.lastUsedAt ? `· used ${new Date(token.lastUsedAt).toLocaleDateString()}` : '· unused'}</small></span>
                {!token.revokedAt && <button type="button" className="icon-text-btn icon-text-btn--danger" onClick={() => handleRevokeToken(token.id)}>Revoke</button>}
              </li>
            ))}
          </ul>

          <h2>Quick clip</h2>
          <form className="knowledge-form" onSubmit={handleCapture}>
            <input value={clipForm.title} onChange={(event) => setClipForm((current) => ({ ...current, title: event.target.value }))} placeholder="Title" aria-label="Clip title" maxLength={250} />
            <input value={clipForm.url} onChange={(event) => setClipForm((current) => ({ ...current, url: event.target.value }))} placeholder="https://…" aria-label="Clip URL" />
            <select value={clipForm.type} onChange={(event) => setClipForm((current) => ({ ...current, type: event.target.value }))} aria-label="Clip type">
              {TYPES.filter(Boolean).map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
            <select value={clipForm.destination} onChange={(event) => setClipForm((current) => ({ ...current, destination: event.target.value }))} aria-label="Clip destination">
              <option value="inbox">Universal Inbox</option>
              <option value="note">New note</option>
            </select>
            <textarea rows={3} value={clipForm.text} onChange={(event) => setClipForm((current) => ({ ...current, text: event.target.value }))} placeholder="Excerpt or page text" aria-label="Clip text" />
            <button type="submit" className="btn btn--primary" disabled={busy}>Save clip</button>
          </form>
        </aside>

        <section className="knowledge-card canvas-main">
          {clips.length === 0 ? <p className="muted">No saved clips yet. Install the extension or use Quick clip.</p> : (
            <div className="clip-layout">
              <ul className="clip-list">
                {clips.map((clip) => (
                  <li key={clip.id} className={selectedId === clip.id ? 'is-selected' : ''}>
                    <button type="button" className="link-btn" onClick={() => setSelectedId(clip.id)}>{clip.bookmarked ? '★ ' : ''}{clip.title || clip.url || 'Untitled clip'}</button>
                    <small>{clip.type} · {clip.source}</small>
                  </li>
                ))}
              </ul>
              {selected && (
                <article className="clip-detail">
                  <div className="project-view__toolbar">
                    <strong>{selected.title || 'Untitled clip'}</strong>
                    <button type="button" className="icon-text-btn" onClick={() => handleToggleBookmark(selected)}>{selected.bookmarked ? 'Remove bookmark' : 'Bookmark'}</button>
                    <button type="button" className="icon-text-btn icon-text-btn--danger" onClick={() => handleDelete(selected)}><TrashIcon size={14} /> Delete</button>
                  </div>
                  {selected.url && <a href={selected.url} target="_blank" rel="noopener noreferrer" className="clip-url">{selected.url}</a>}
                  {selected.noteId && <button type="button" className="btn btn--ghost" onClick={() => navigate(`/notes/${selected.noteId}`)}>Open note</button>}
                  {selected.inboxItemId && <button type="button" className="btn btn--ghost" onClick={() => navigate('/inbox')}>Open Inbox</button>}
                  {selected.excerpt && <blockquote className="clip-excerpt">{selected.excerpt}</blockquote>}
                  {selected.highlights.length > 0 && (
                    <ul className="clip-highlights">
                      {selected.highlights.map((item) => <li key={item}>{item} <button type="button" className="link-btn" onClick={() => handleRemoveHighlight(item)}>remove</button></li>)}
                    </ul>
                  )}
                  <form className="knowledge-form knowledge-form--row" onSubmit={handleAddHighlight}>
                    <input value={highlightText} onChange={(event) => setHighlightText(event.target.value)} placeholder="Add a highlight note…" aria-label="New highlight" maxLength={2000} />
                    <button type="submit" className="btn btn--ghost" disabled={!highlightText.trim()}>Add highlight</button>
                  </form>
                  {selected.contentHtml && <div className="clip-content" dangerouslySetInnerHTML={{ __html: selected.contentHtml }} />}
                </article>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
