import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { listNotes, uploadNoteFile } from '../api/notes.js';
import {
  bulkDownloadFiles,
  createFileAnnotation,
  deleteFileAnnotation,
  extractFileText,
  getFileText,
  listFileAnnotations,
  listFileVersions,
  listFiles,
  mergePdfFiles,
  restoreFileVersion,
  rotatePdfFile,
  searchDocuments,
  sendFileToInbox,
  splitPdfFile,
  uploadFileVersion,
} from '../api/documents.js';
import Logo from '../components/Logo.jsx';
import { DownloadIcon, FileTextIcon, PlusIcon, TrashIcon } from '../components/Icons.jsx';
import WorkspaceSwitcher from '../components/WorkspaceSwitcher.jsx';
import { getErrorMessage } from '../utils/errors.js';

const CATEGORIES = ['', 'pdf', 'image', 'audio', 'video', 'document', 'spreadsheet', 'presentation', 'text', 'archive'];
const ANNOTATION_TYPES = ['comment', 'highlight', 'drawing', 'underline', 'sticky'];
const COLORS = ['orange', 'amber', 'green', 'blue', 'purple', 'red', 'gray'];

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export default function Documents() {
  const navigate = useNavigate();
  const [files, setFiles] = useState([]);
  const [notes, setNotes] = useState([]);
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [docQuery, setDocQuery] = useState('');
  const [docResults, setDocResults] = useState(null);
  const [uploadNoteId, setUploadNoteId] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [annotations, setAnnotations] = useState([]);
  const [versions, setVersions] = useState([]);
  const [extracted, setExtracted] = useState('');
  const [busy, setBusy] = useState(false);
  const [annotationType, setAnnotationType] = useState('comment');
  const [annotationPage, setAnnotationPage] = useState('1');
  const [annotationComment, setAnnotationComment] = useState('');
  const [annotationColor, setAnnotationColor] = useState('orange');
  const [mergeSelection, setMergeSelection] = useState([]);
  const [mergeNoteId, setMergeNoteId] = useState('');
  const [mergeName, setMergeName] = useState('merged');
  const [splitPages, setSplitPages] = useState('');
  const [crop, setCrop] = useState({ x: '0', y: '0', w: '100', h: '100' });
  const [stroke, setStroke] = useState([]);
  const drawingRef = useRef(null);
  const previewRef = useRef(null);

  const selected = useMemo(() => files.find((file) => file.id === selectedId) ?? null, [files, selectedId]);

  const loadFiles = useCallback(async (keepSelection = true) => {
    try {
      const list = await listFiles({ category: category || undefined, search: search.trim() || undefined });
      setFiles(list);
      setSelectedId((current) => (keepSelection && list.some((file) => file.id === current) ? current : list[0]?.id ?? null));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load files'));
    }
  }, [category, search]);

  useEffect(() => {
    let active = true;
    async function init() {
      await Promise.resolve();
      if (!active) return;
      try {
        const noteList = await listNotes({ limit: 100, sort: 'updated' });
        const rows = Array.isArray(noteList) ? noteList : noteList?.notes ?? [];
        setNotes(rows);
        if (rows[0]) {
          setUploadNoteId((current) => current || String(rows[0].id));
          setMergeNoteId((current) => current || String(rows[0].id));
        }
      } catch {
        // Notes are optional for browsing files.
      }
      await loadFiles(false);
    }
    init();
    return () => { active = false; };
  }, [loadFiles]);

  useEffect(() => {
    let active = true;
    async function loadDetail() {
      await Promise.resolve();
      if (!active || !selectedId) {
        setAnnotations([]);
        setVersions([]);
        setExtracted('');
        return;
      }
      try {
        const [annotationRows, versionRows, textRow] = await Promise.all([
          listFileAnnotations(selectedId),
          listFileVersions(selectedId),
          getFileText(selectedId).catch(() => null),
        ]);
        if (!active) return;
        setAnnotations(annotationRows);
        setVersions(versionRows);
        setExtracted(textRow?.content ?? '');
      } catch (err) {
        if (active) toast.error(getErrorMessage(err, 'Could not load file details'));
      }
    }
    loadDetail();
    return () => { active = false; };
  }, [selectedId]);

  async function handleUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !uploadNoteId) {
      if (!uploadNoteId) toast.error('Choose a note for this file first');
      return;
    }
    setBusy(true);
    try {
      const attachment = await uploadNoteFile(Number(uploadNoteId), file);
      toast.success('File uploaded');
      await loadFiles(false);
      setSelectedId(attachment.id);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not upload the file'));
    } finally {
      setBusy(false);
    }
  }

  async function handleExtract(ocr) {
    if (!selected) return;
    setBusy(true);
    try {
      const result = await extractFileText(selected.id, { ocr });
      setExtracted(result.text.content);
      toast.success(ocr ? 'OCR finished' : 'Text extracted');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not extract text'));
    } finally {
      setBusy(false);
    }
  }

  async function handleNewVersion(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !selected) return;
    setBusy(true);
    try {
      await uploadFileVersion(selected.id, file);
      setVersions(await listFileVersions(selected.id));
      await loadFiles();
      toast.success('New version saved');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save the new version'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore(versionId) {
    setBusy(true);
    try {
      await restoreFileVersion(selected.id, versionId);
      setVersions(await listFileVersions(selected.id));
      await loadFiles();
      toast.success('Version restored');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not restore the version'));
    } finally {
      setBusy(false);
    }
  }

  async function handleAnnotation(event) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    try {
      const annotation = await createFileAnnotation(selected.id, {
        page: Number(annotationPage) || 1,
        type: annotationType,
        color: annotationColor,
        comment: annotationComment.trim(),
        data: null,
      });
      setAnnotations((current) => [...current, annotation]);
      setAnnotationComment('');
      toast.success('Annotation saved');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save the annotation'));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAnnotation(annotationId) {
    try {
      await deleteFileAnnotation(selected.id, annotationId);
      setAnnotations((current) => current.filter((item) => item.id !== annotationId));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not delete the annotation'));
    }
  }

  async function handleMerge(event) {
    event.preventDefault();
    if (mergeSelection.length < 2 || !mergeNoteId) {
      toast.error('Select at least two PDFs and a destination note');
      return;
    }
    setBusy(true);
    try {
      const merged = await mergePdfFiles({ attachment_ids: mergeSelection, note_id: Number(mergeNoteId), name: mergeName.trim() || 'merged' });
      setMergeSelection([]);
      await loadFiles(false);
      setSelectedId(merged.id);
      toast.success('PDFs merged');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not merge PDFs'));
    } finally {
      setBusy(false);
    }
  }

  async function handleSplit() {
    const pages = splitPages.split(',').map((value) => Number(value.trim())).filter((value) => Number.isInteger(value) && value > 0);
    if (!pages.length) {
      toast.error('Enter page numbers like 1, 3, 5');
      return;
    }
    setBusy(true);
    try {
      const created = await splitPdfFile(selected.id, pages);
      await loadFiles();
      toast.success(`${created.length} PDF${created.length === 1 ? '' : 's'} created`);
      if (created[0]) setSelectedId(created[0].id);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not split the PDF'));
    } finally {
      setBusy(false);
    }
  }

  async function handleRotate(angle) {
    setBusy(true);
    try {
      await rotatePdfFile(selected.id, angle);
      setVersions(await listFileVersions(selected.id));
      await loadFiles();
      toast.success(`Rotated ${angle}°`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not rotate the PDF'));
    } finally {
      setBusy(false);
    }
  }

  async function handleCrop() {
    if (!selected || selected.category !== 'image') return;
    setBusy(true);
    try {
      const response = await fetch(selected.url, { credentials: 'include' });
      if (!response.ok) throw new Error('Could not load image');
      const blob = await response.blob();
      const bitmap = await createImageBitmap(blob);
      const x = Math.max(0, Math.min(95, Number(crop.x) || 0)) / 100;
      const y = Math.max(0, Math.min(95, Number(crop.y) || 0)) / 100;
      const w = Math.max(1, Math.min(100, Number(crop.w) || 100)) / 100;
      const h = Math.max(1, Math.min(100, Number(crop.h) || 100)) / 100;
      const sx = Math.round(bitmap.width * x);
      const sy = Math.round(bitmap.height * y);
      const sw = Math.max(1, Math.min(bitmap.width - sx, Math.round(bitmap.width * w)));
      const sh = Math.max(1, Math.min(bitmap.height - sy, Math.round(bitmap.height * h)));
      const canvas = document.createElement('canvas');
      canvas.width = sw;
      canvas.height = sh;
      canvas.getContext('2d').drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh);
      const cropped = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      const file = new File([cropped], `${(selected.name || 'image').replace(/\.[^.]+$/, '')}-cropped.png`, { type: 'image/png' });
      await uploadFileVersion(selected.id, file);
      setVersions(await listFileVersions(selected.id));
      await loadFiles();
      toast.success('Image cropped');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not crop the image'));
    } finally {
      setBusy(false);
    }
  }

  async function handleSendToInbox() {
    if (!selected) return;
    setBusy(true);
    try {
      await sendFileToInbox(selected.id);
      toast.success('File sent to Universal Inbox');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not send the file to the inbox'));
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkDownload(ids) {
    if (!ids.length) {
      toast.error('Select files to download');
      return;
    }
    setBusy(true);
    try {
      const blob = await bulkDownloadFiles(ids);
      triggerDownload(blob, 'memospace-files.zip');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not download files'));
    } finally {
      setBusy(false);
    }
  }

  function handlePointerDown(event) {
    if (!previewRef.current) return;
    const rect = previewRef.current.getBoundingClientRect();
    const point = { x: Number((((event.clientX - rect.left) / rect.width) * 100).toFixed(2)), y: Number((((event.clientY - rect.top) / rect.height) * 100).toFixed(2)) };
    setStroke([point]);
    drawingRef.current = true;
  }

  function handlePointerMove(event) {
    if (!drawingRef.current || !previewRef.current) return;
    const rect = previewRef.current.getBoundingClientRect();
    const point = { x: Number((((event.clientX - rect.left) / rect.width) * 100).toFixed(2)), y: Number((((event.clientY - rect.top) / rect.height) * 100).toFixed(2)) };
    setStroke((current) => [...current, point]);
  }

  async function handlePointerUp() {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (stroke.length < 2 || !selected) {
      setStroke([]);
      return;
    }
    try {
      const annotation = await createFileAnnotation(selected.id, { page: Number(annotationPage) || 1, type: 'drawing', color: annotationColor, comment: '', data: { points: stroke } });
      setAnnotations((current) => [...current, annotation]);
      setStroke([]);
      toast.success('Drawing saved');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save the drawing'));
    }
  }

  async function handleDocSearch(event) {
    event.preventDefault();
    if (!docQuery.trim()) { setDocResults(null); return; }
    try { setDocResults(await searchDocuments({ q: docQuery.trim() })); } catch (err) { toast.error(getErrorMessage(err, 'Document search failed')); }
  }

  const drawings = annotations.filter((item) => item.type === 'drawing' && item.data?.points?.length > 1);

  return (
    <main id="main-content" className="shell shell--dashboard documents-shell">
      <header className="app-header">
        <div className="app-header__top">
          <div className="app-header__brand">
            <button
              type="button"
              className="menu-button"
              aria-label="Back to notes"
              title="Back to notes"
              onClick={() => navigate('/')}
            >
              <FileTextIcon size={20} />
            </button>
            <Logo className="app-header__logo" size={32} onClick={() => navigate('/')} />
          </div>
          <div className="header-actions">
            <WorkspaceSwitcher variant="compact" />
            <button type="button" className="ghost calendar-nav-link" onClick={() => navigate('/knowledge')}>Knowledge</button>
            <button type="button" className="ghost calendar-nav-link" onClick={() => navigate('/')}>Notes</button>
          </div>
        </div>
      </header>
      <div className="page-heading documents-heading">
        <h1>Files &amp; <em className="heading-accent">documents</em></h1>
        <p className="muted">Preview, annotate, extract text and manage versions of everything attached to your notes.</p>
      </div>

      <section className="knowledge-card">
        <h2>Search document text and transcripts</h2>
        <form className="knowledge-form knowledge-form--row" onSubmit={handleDocSearch}>
          <input type="search" value={docQuery} onChange={(event) => setDocQuery(event.target.value)} placeholder="Search extracted PDF/OCR text and audio transcripts…" aria-label="Search document text" />
          <button type="submit" className="btn btn--primary">Search</button>
        </form>
        {docResults && (
          <div className="views-universal">
            <div><h3>Documents</h3>{docResults.documents.length === 0 ? <p className="muted">No document matches.</p> : docResults.documents.map((item) => (
              <button key={item.attachmentId} type="button" className="doc-search-result" onClick={() => { setCategory(''); setSearch(''); setSelectedId(item.attachmentId); }}>
                <strong>{item.title}</strong><small>{item.source} {item.pageCount ? `· ${item.pageCount}p` : ''} · {item.noteTitle}</small><span>{item.snippet}</span>
              </button>
            ))}</div>
            <div><h3>Transcripts</h3>{docResults.transcripts.length === 0 ? <p className="muted">No transcript matches.</p> : docResults.transcripts.map((item) => (
              <button key={item.id} type="button" className="doc-search-result" onClick={() => navigate(`/notes/${item.noteId}`)}>
                <strong>{item.title}</strong><small>{item.language || 'transcript'} · {item.status}</small><span>{item.snippet}</span>
              </button>
            ))}</div>
          </div>
        )}
      </section>

      <section className="knowledge-card documents-toolbar">
        <div className="project-view__toolbar">
          <label className="project-view__filter"><span>Type</span>
            <select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Filter files by type">
              {CATEGORIES.map((value) => <option key={value || 'all'} value={value}>{value || 'All files'}</option>)}
            </select>
          </label>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search file names…" aria-label="Search files" />
          <label className="project-view__filter"><span>Upload to note</span>
            <select value={uploadNoteId} onChange={(event) => setUploadNoteId(event.target.value)} aria-label="Upload destination note">
              {notes.map((note) => <option key={note.id} value={String(note.id)}>{note.title || 'Untitled note'}</option>)}
            </select>
          </label>
          <label className="btn btn--primary documents-upload-btn">
            {busy ? 'Working…' : 'Upload file'}
            <input type="file" className="visually-hidden" onChange={handleUpload} disabled={busy} aria-label="Upload a file" />
          </label>
          <button type="button" className="icon-text-btn" disabled={busy} onClick={() => handleBulkDownload(files.map((file) => file.id))}><DownloadIcon size={14} /> Download all</button>
        </div>
      </section>

      <div className="documents-layout">
        <aside className="knowledge-card documents-list">
          <h2>Library</h2>
          {files.length === 0 ? <p className="muted">No files match these filters yet.</p> : (
            <ul className="documents-list__items">
              {files.map((file) => (
                <li key={file.id} className={selectedId === file.id ? 'is-selected' : ''}>
                  <button type="button" className="documents-list__item" onClick={() => setSelectedId(file.id)}>
                    <FileTextIcon size={16} />
                    <span><strong>{file.name || `File ${file.id}`}</strong><small>{file.category} · {file.noteTitle || 'Note'}</small></span>
                  </button>
                  {file.category === 'pdf' && (
                    <label className="documents-merge-check" title="Select for merge">
                      <input type="checkbox" checked={mergeSelection.includes(file.id)} onChange={(event) => setMergeSelection((current) => (event.target.checked ? [...current, file.id] : current.filter((id) => id !== file.id)))} aria-label={`Select ${file.name} for merge`} />
                    </label>
                  )}
                </li>
              ))}
            </ul>
          )}
        </aside>

        <section className="knowledge-card documents-viewer">
          {!selected ? <p className="muted">Select a file to preview it.</p> : (
            <>
              <div className="project-view__toolbar">
                <strong>{selected.name || `File ${selected.id}`}</strong>
                <span className="muted">{selected.category} · {selected.mimeType}</span>
                <a className="icon-text-btn" href={`${selected.url}?download=1`} download={selected.name || true}><DownloadIcon size={14} /> Download</a>
                <a className="icon-text-btn" href={`/notes/${selected.noteId}`} onClick={(event) => { event.preventDefault(); navigate(`/notes/${selected.noteId}`); }}>Open note</a>
              </div>

              <div className="documents-preview" ref={previewRef}>
                {selected.category === 'image' && (
                  <>
                    <img src={selected.url} alt={selected.name || 'Image preview'} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerLeave={handlePointerUp} draggable={false} />
                    <svg className="documents-drawing" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                      {drawings.map((item) => <polyline key={item.id} points={item.data.points.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke={`var(--${item.color === 'amber' ? 'warning' : 'accent-primary'})`} strokeWidth="1.5" />)}
                      {stroke.length > 1 && <polyline points={stroke.map((point) => `${point.x},${point.y}`).join(' ')} fill="none" stroke="var(--accent-primary)" strokeWidth="1.5" />}
                    </svg>
                  </>
                )}
                {selected.category === 'pdf' && <iframe title={selected.name || 'PDF preview'} src={`${selected.url}?inline=1`} className="documents-pdf-frame" />}
                {selected.category === 'audio' && <audio controls src={`${selected.url}?inline=1`} className="documents-audio" />}
                {selected.category === 'video' && <video controls src={`${selected.url}?inline=1`} className="documents-video" />}
                {!['image', 'pdf', 'audio', 'video'].includes(selected.category) && (
                  <div className="documents-fallback"><FileTextIcon size={28} /><p>Preview is not available for this file type. Download it to open locally.</p></div>
                )}
              </div>

              {selected.category === 'pdf' && (
                <div className="documents-actions">
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleRotate(90)}>Rotate 90°</button>
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleRotate(180)}>Rotate 180°</button>
                  <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => handleRotate(270)}>Rotate 270°</button>
                  <input value={splitPages} onChange={(event) => setSplitPages(event.target.value)} placeholder="Split pages e.g. 1, 3" aria-label="Pages to split" />
                  <button type="button" className="btn btn--ghost" disabled={busy || !splitPages.trim()} onClick={handleSplit}>Split PDF</button>
                </div>
              )}
              {selected.category === 'image' && (
                <div className="documents-actions">
                  <label>Crop X%<input type="number" min="0" max="95" value={crop.x} onChange={(event) => setCrop((current) => ({ ...current, x: event.target.value }))} /></label>
                  <label>Crop Y%<input type="number" min="0" max="95" value={crop.y} onChange={(event) => setCrop((current) => ({ ...current, y: event.target.value }))} /></label>
                  <label>Width%<input type="number" min="1" max="100" value={crop.w} onChange={(event) => setCrop((current) => ({ ...current, w: event.target.value }))} /></label>
                  <label>Height%<input type="number" min="1" max="100" value={crop.h} onChange={(event) => setCrop((current) => ({ ...current, h: event.target.value }))} /></label>
                  <button type="button" className="btn btn--primary" disabled={busy} onClick={handleCrop}>Apply crop</button>
                  <span className="muted">Draw directly on the image to save a sketch annotation.</span>
                </div>
              )}

              <div className="documents-panels">
                <section>
                  <h3>Annotations</h3>
                  <form className="knowledge-form documents-annotation-form" onSubmit={handleAnnotation}>
                    <div className="knowledge-form--row">
                      <label>Page <input type="number" min="1" value={annotationPage} onChange={(event) => setAnnotationPage(event.target.value)} /></label>
                      <label>Type
                        <select value={annotationType} onChange={(event) => setAnnotationType(event.target.value)}>
                          {ANNOTATION_TYPES.map((value) => <option key={value} value={value}>{value}</option>)}
                        </select>
                      </label>
                      <label>Color
                        <select value={annotationColor} onChange={(event) => setAnnotationColor(event.target.value)}>
                          {COLORS.map((value) => <option key={value} value={value}>{value}</option>)}
                        </select>
                      </label>
                    </div>
                    <input value={annotationComment} onChange={(event) => setAnnotationComment(event.target.value)} placeholder="Comment or highlight note" aria-label="Annotation comment" maxLength={2000} />
                    <button type="submit" className="btn btn--ghost" disabled={busy}><PlusIcon size={14} /> Add annotation</button>
                  </form>
                  {annotations.length === 0 ? <p className="muted">No annotations yet.</p> : (
                    <ul className="documents-annotations">
                      {annotations.map((item) => (
                        <li key={item.id}>
                          <span className="documents-annotation__tag">{item.type} · p.{item.page}</span>
                          <span>{item.comment || (item.type === 'drawing' ? 'Drawing' : '—')}</span>
                          <button type="button" className="project-column__delete" aria-label="Delete annotation" onClick={() => handleDeleteAnnotation(item.id)}><TrashIcon size={13} /></button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section>
                  <h3>Extracted text</h3>
                  <div className="documents-actions">
                    <button type="button" className="btn btn--ghost" disabled={busy || !['pdf', 'image'].includes(selected.category)} onClick={() => handleExtract(false)}>Extract text</button>
                    <button type="button" className="btn btn--ghost" disabled={busy || !['pdf', 'image'].includes(selected.category)} onClick={() => handleExtract(true)}>OCR scanned pages</button>
                    <button type="button" className="btn btn--ghost" onClick={handleSendToInbox} disabled={busy}>Send to inbox</button>
                  </div>
                  <textarea className="documents-text" rows={5} value={extracted} readOnly placeholder="Extracted PDF text or OCR output appears here." aria-label="Extracted text" />
                </section>

                <section>
                  <h3>Versions</h3>
                  <div className="documents-actions">
                    <label className="btn btn--ghost documents-upload-btn">
                      Upload new version
                      <input type="file" className="visually-hidden" onChange={handleNewVersion} disabled={busy} aria-label="Upload new file version" />
                    </label>
                  </div>
                  {versions.length === 0 ? <p className="muted">No previous versions.</p> : (
                    <ul className="documents-versions">
                      {versions.map((version) => (
                        <li key={version.id}>
                          <span>v{version.versionNumber} · {version.name || 'file'}</span>
                          <button type="button" className="icon-text-btn" disabled={busy} onClick={() => handleRestore(version.id)}>Restore</button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </>
          )}
        </section>

        <aside className="knowledge-card documents-merge">
          <h2>Merge PDFs</h2>
          <form className="knowledge-form" onSubmit={handleMerge}>
            <label>Destination note
              <select value={mergeNoteId} onChange={(event) => setMergeNoteId(event.target.value)}>
                {notes.map((note) => <option key={note.id} value={String(note.id)}>{note.title || 'Untitled note'}</option>)}
              </select>
            </label>
            <label>Merged file name
              <input value={mergeName} onChange={(event) => setMergeName(event.target.value)} maxLength={100} />
            </label>
            <button type="submit" className="btn btn--primary" disabled={busy || mergeSelection.length < 2}>Merge {mergeSelection.length || ''} PDFs</button>
            <p className="muted">Tick PDFs in the library list, then merge them into a new file on the chosen note.</p>
          </form>
        </aside>
      </div>
    </main>
  );
}
