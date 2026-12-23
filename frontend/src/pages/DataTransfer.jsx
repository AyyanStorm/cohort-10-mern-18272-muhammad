import { useCallback, useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { useNavigate } from 'react-router-dom';

import { applyImport, exportWorkspace, listImportJobs, previewImport } from '../api/dataTransfer.js';
import Logo from '../components/Logo.jsx';
import { DownloadIcon, FileTextIcon, PlusIcon } from '../components/Icons.jsx';
import { getErrorMessage } from '../utils/errors.js';

const ACCEPT = '.zip,.json,.md,.markdown,.txt,.html,.htm,.docx,.pdf,.enex,.csv,.one,.onepkg';

export default function DataTransfer() {
  const navigate = useNavigate();
  const inputRef = useRef(null);
  const [exporting, setExporting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [jobs, setJobs] = useState([]);

  const loadJobs = useCallback(async () => {
    try { setJobs(await listImportJobs()); } catch { /* keep empty */ }
  }, []);

  useEffect(() => {
    Promise.resolve().then(loadJobs);
  }, [loadJobs]);

  async function handleExport() {
    setExporting(true);
    try {
      const { blob, filename } = await exportWorkspace();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success('Workspace backup downloaded');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not export the workspace'));
    } finally {
      setExporting(false);
    }
  }

  async function handleFileChange(event) {
    const picked = event.target.files?.[0];
    event.target.value = '';
    if (!picked) return;
    setFile(picked);
    setPreview(null);
    setResult(null);
    setBusy(true);
    try {
      setPreview(await previewImport(picked));
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not read that import file'));
    } finally {
      setBusy(false);
    }
  }

  async function handleApply() {
    if (!file) return;
    setBusy(true);
    try {
      const applied = await applyImport(file);
      setResult(applied);
      setPreview(null);
      setFile(null);
      toast.success(`Imported ${applied.imported?.notes ?? 0} notes and ${applied.imported?.tasks ?? 0} tasks`);
      loadJobs();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not apply the import'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main id="main-content" className="shell shell--dashboard knowledge-shell">
      <header className="app-header projects-header">
        <button type="button" className="menu-btn" onClick={() => navigate('/profile')}><FileTextIcon size={18} /><span>Profile</span></button>
        <div className="brand"><Logo /><span className="brand__name">Import &amp; export</span></div>
        <div className="header-actions"><button type="button" className="btn btn--ghost" onClick={() => navigate('/files')}>Files</button></div>
      </header>

      <section className="knowledge-card">
        <h2>Full workspace backup</h2>
        <p className="muted">Download notes, folders, tags, tasks, attachments and settings as a portable zip with a manifest summary. The existing notes JSON export in Profile stays unchanged.</p>
        <button type="button" className="btn btn--primary" onClick={handleExport} disabled={exporting}><DownloadIcon size={15} /> {exporting ? 'Preparing backup…' : 'Export full backup (.zip)'}</button>
      </section>

      <section className="knowledge-card">
        <h2>Import with preview</h2>
        <p className="muted">Supports MemoSpace backup zips and notes JSON, Markdown, TXT, HTML, DOCX, text PDFs, CSV, Evernote .enex, Notion export zips and Obsidian vault zips. Duplicate notes and tasks are detected before import.</p>
        <div className="profile-data-actions">
          <button type="button" className="btn btn--primary" onClick={() => inputRef.current?.click()} disabled={busy}><PlusIcon size={15} /> {busy ? 'Reading file…' : 'Choose file to preview'}</button>
          <input ref={inputRef} type="file" accept={ACCEPT} onChange={handleFileChange} className="visually-hidden" aria-label="Choose file to import" />
          <span className="muted">OneNote .one/.onepkg is not supported. Export it to PDF, DOCX or Markdown first.</span>
        </div>
        {file && <p className="muted">Selected: <strong>{file.name}</strong> ({Math.round(file.size / 1024)} KB)</p>}
        {preview && (
          <div className="transfer-preview">
            <h3>Preview · {preview.source}</h3>
            <div className="transfer-stats">
              <span><strong>{preview.summary.notes}</strong> notes</span>
              <span><strong>{preview.summary.tasks}</strong> tasks</span>
              <span><strong>{preview.summary.folders}</strong> folders</span>
              <span><strong>{preview.summary.tags}</strong> tags</span>
              <span><strong>{preview.summary.attachments}</strong> files</span>
              <span><strong>{preview.summary.duplicates}</strong> duplicates</span>
            </div>
            <ul className="transfer-notes">
              {preview.notes.slice(0, 20).map((note) => (
                <li key={`${note.index}-${note.title}`}>
                  <strong>{note.title}</strong>{note.duplicate ? <em className="transfer-dup"> · duplicate, will skip</em> : null}
                  <small>{note.preview}</small>
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn--primary" onClick={handleApply} disabled={busy}>Import {preview.summary.notes} notes</button>
          </div>
        )}
        {result && (
          <div className="transfer-preview">
            <h3>Import complete · {result.source}</h3>
            <p>Notes {result.imported.notes} · Tasks {result.imported.tasks} · Files {result.imported.attachments} · Skipped notes {result.skipped.notes}</p>
            {result.warnings?.length > 0 && <ul>{result.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
          </div>
        )}
      </section>

      <section className="knowledge-card">
        <h2>Recent imports</h2>
        {jobs.length === 0 ? <p className="muted">No imports recorded yet.</p> : (
          <ul className="transfer-notes">
            {jobs.map((job) => (
              <li key={job.id}>
                <strong>{job.fileName}</strong> · {job.source} · {job.status}
                <small>{new Date(job.createdAt).toLocaleString()} {job.errorMessage ? `· ${job.errorMessage}` : ''}</small>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
