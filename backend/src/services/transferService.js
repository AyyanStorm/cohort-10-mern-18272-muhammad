import { readFile } from 'node:fs/promises';
import path from 'node:path';

import JSZip from 'jszip';
import mammoth from 'mammoth';

import { db } from '../config/db.js';
import { logger } from '../config/logger.js';
import tagRepository from '../repositories/tagRepository.js';
import storageProvider from '../storage/index.js';
import { AppError } from '../utils/AppError.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { sanitizeNoteContent, sanitizeTitle } from '../utils/sanitize.js';
import attachmentService from './attachmentService.js';
import { extractPdfText } from './documentService.js';
import noteService from './noteService.js';
import taskService from './taskService.js';

const MAX_PREVIEW_NOTES = 100;
const SUPPORTED_EXTENSIONS = ['.zip', '.json', '.md', '.markdown', '.txt', '.html', '.htm', '.docx', '.pdf', '.enex', '.csv', '.one', '.onepkg'];

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripExt(name) {
  return String(name || 'Imported note').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported note';
}

function textToHtml(text) {
  const lines = String(text ?? '').split(/\r?\n/);
  const parts = [];
  let inList = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) { if (inList) { parts.push('</ul>'); inList = false; } continue; }
    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      if (inList) { parts.push('</ul>'); inList = false; }
      const level = Math.min(4, heading[1].length + 1);
      parts.push(`<h${level}>${escapeHtml(heading[2])}</h${level}>`);
      continue;
    }
    const bullet = /^[-*+]\s+(.+)$/.exec(line);
    if (bullet) {
      if (!inList) { parts.push('<ul>'); inList = true; }
      parts.push(`<li>${escapeHtml(bullet[1])}</li>`);
      continue;
    }
    if (inList) { parts.push('</ul>'); inList = false; }
    parts.push(`<p>${escapeHtml(line)}</p>`);
  }
  if (inList) parts.push('</ul>');
  return parts.join('') || '<p></p>';
}

function convertMarkdown(text) {
  let html = escapeHtml(String(text ?? ''));
  html = html.replace(/^######\s+(.+)$/gm, '<h6>$1</h6>')
    .replace(/^#####\s+(.+)$/gm, '<h5>$1</h5>')
    .replace(/^####\s+(.+)$/gm, '<h4>$1</h4>')
    .replace(/^###\s+(.+)$/gm, '<h3>$1</h3>')
    .replace(/^##\s+(.+)$/gm, '<h2>$1</h2>')
    .replace(/^#\s+(.+)$/gm, '<h2>$1</h2>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/^\s*[-*+]\s+(.+)$/gm, '<li>$1</li>')
    .replace(/(<li>.*<\/li>\n?)+/gs, (match) => `<ul>${match}</ul>`);
  const blocks = html.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean).map((block) => {
    if (/^<(h[1-6]|ul|ol|blockquote|pre|p)[\s>]/.test(block)) return block;
    return `<p>${block.replace(/\n/g, '<br>')}</p>`;
  });
  return blocks.join('') || '<p></p>';
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (ch !== '\r') field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((cells) => cells.some((cell) => cell.trim()));
}

function htmlToTextTitle(html, fallback) {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return sanitizeTitle(titleMatch?.[1]?.replace(/<[^>]+>/g, '').trim() || fallback);
}

function cleanHtmlDocument(html) {
  const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html);
  const body = bodyMatch ? bodyMatch[1] : html;
  return body
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
    .replace(/ on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/<title[\s\S]*?<\/title>/gi, '');
}

function decodeXml(value) {
  return String(value ?? '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&').replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)));
}

function workspaceQuery(table) {
  const query = db(table);
  const workspaceId = currentWorkspaceId();
  if (workspaceId) query.where((builder) => builder.where('workspace_id', workspaceId).orWhereNull('workspace_id'));
  return query;
}

async function buildExport(userId) {
  const notes = await workspaceQuery('notes')
    .where({ user_id: userId })
    .whereNull('deleted_at')
    .select('id', 'title', 'content', 'created_at', 'updated_at', 'folder_id', 'is_pinned', 'is_favorite', 'color', 'note_type', 'note_date', 'archived_at')
    .orderBy('id', 'asc');
  const folders = await workspaceQuery('folders').where({ user_id: userId }).select('id', 'parent_id', 'name', 'color', 'icon', 'pinned', 'favorite', 'cover').orderBy('id', 'asc');
  const tags = await workspaceQuery('tags').where({ user_id: userId }).select('id', 'name', 'color', 'parent_id').orderBy('id', 'asc');
  const noteIds = notes.map((note) => note.id);
  const noteTags = noteIds.length ? await db('note_tags').whereIn('note_id', noteIds).select('note_id', 'tag_id') : [];
  const tasks = await workspaceQuery('tasks').where({ user_id: userId }).whereNull('deleted_at').select('id', 'note_id', 'title', 'description', 'status', 'priority', 'start_date', 'due_date', 'completed_at', 'progress', 'recurrence_rule', 'recurrence_until').orderBy('id', 'asc');
  const attachments = noteIds.length ? await db('note_attachments').whereIn('note_id', noteIds).select('id', 'note_id', 'original_name', 'mime_type', 'size_bytes', 'file_category', 'file_path').orderBy('id', 'asc') : [];
  const user = await db('users').where({ id: userId }).select('ai_suggestions_enabled').first();
  const zip = new JSZip();
  const attachmentEntries = [];
  for (const attachment of attachments) {
    try {
      const target = storageProvider.serveTarget(attachment.file_path);
      const buffer = await readFile(path.join(target.rootDir, target.filename));
      const safeName = String(attachment.original_name || `file-${attachment.id}`).replace(/[\\/]/g, '_');
      const zipPath = `attachments/${attachment.id}/${safeName}`;
      zip.file(zipPath, buffer);
      attachmentEntries.push({ id: attachment.id, note_id: attachment.note_id, original_name: attachment.original_name, mime_type: attachment.mime_type, size_bytes: attachment.size_bytes, file_category: attachment.file_category, zip_path: zipPath });
    } catch (error) {
      logger.warn({ event: 'workspace_export.attachment_missing', attachmentId: attachment.id, err: error }, 'attachment file missing during export');
    }
  }
  const manifest = {
    format: 'memospace-workspace',
    version: 1,
    exportedAt: new Date().toISOString(),
    summary: { notes: notes.length, folders: folders.length, tags: tags.length, noteTags: noteTags.length, tasks: tasks.length, attachments: attachmentEntries.length },
    data: {
      notes: notes.map(({ content: _content, ...note }) => note),
      noteContents: Object.fromEntries(notes.map((note) => [note.id, note.content])),
      folders,
      tags,
      noteTags,
      tasks,
      attachments: attachmentEntries,
      settings: { aiSuggestionsEnabled: Boolean(user?.ai_suggestions_enabled) },
    },
  };
  zip.file('manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('data/export.json', JSON.stringify({ exportedAt: manifest.exportedAt, version: 1, notes: notes.map(({ content, ...note }) => ({ ...note, content })) }, null, 2));
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return { buffer, manifest: manifest.summary };
}

async function parseBackup(userId, zip) {
  const manifestFile = zip.file('manifest.json');
  if (!manifestFile) throw new AppError('The backup is missing manifest.json', 400, 'INVALID_BACKUP');
  let manifest;
  try { manifest = JSON.parse(await manifestFile.async('string')); } catch { throw new AppError('The backup manifest is not valid JSON', 400, 'INVALID_BACKUP'); }
  if (manifest.format !== 'memospace-workspace' || !manifest.data) throw new AppError('This zip is not a MemoSpace workspace backup', 400, 'INVALID_BACKUP');
  const data = manifest.data;
  const rawNotes = (data.notes || []).map((note) => ({ ...note, content: data.noteContents?.[note.id] ?? data.noteContents?.[String(note.id)] ?? note.content ?? '' }));
  const existingNotes = await workspaceQuery('notes').where({ user_id: userId }).whereNull('deleted_at').select('title', 'content');
  const existingKeys = new Set(existingNotes.map((note) => `${note.title}\u0000${note.content}`));
  const existingTasks = await workspaceQuery('tasks').where({ user_id: userId }).whereNull('deleted_at').select('title', 'description');
  const taskKeys = new Set(existingTasks.map((task) => `${task.title}\u0000${task.description || ''}`));
  const notes = rawNotes.map((note, index) => {
    const title = sanitizeTitle(note.title) || 'Untitled';
    const content = sanitizeNoteContent(note.content || '');
    const duplicate = existingKeys.has(`${title}\u0000${content}`);
    return { index, id: note.id, title, content, duplicate, folder_id: note.folder_id ?? null, is_pinned: Boolean(note.is_pinned), is_favorite: Boolean(note.is_favorite), color: note.color ?? null, tags: (data.noteTags || []).filter((row) => Number(row.note_id) === Number(note.id)).map((row) => Number(row.tag_id)) };
  });
  const tasks = (data.tasks || []).map((task, index) => ({ index, ...task, duplicate: taskKeys.has(`${task.title}\u0000${task.description || ''}`) }));
  return {
    source: 'memospace-backup',
    fileName: manifest.exportedAt ? `memospace-backup-${String(manifest.exportedAt).slice(0, 10)}.zip` : 'memospace-backup.zip',
    summary: {
      notes: notes.length,
      tasks: tasks.length,
      folders: (data.folders || []).length,
      tags: (data.tags || []).length,
      attachments: (data.attachments || []).length,
      duplicates: notes.filter((note) => note.duplicate).length + tasks.filter((task) => task.duplicate).length,
    },
    notes: notes.slice(0, MAX_PREVIEW_NOTES).map(({ content, ...note }) => ({ ...note, preview: content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140) })),
    tasks: tasks.slice(0, MAX_PREVIEW_NOTES).map(({ title, duplicate, index }) => ({ index, title, duplicate })),
    _raw: { data, notes, tasks },
  };
}

async function parseParsedNotes(userId, source, fileName, notes) {
  const existing = await workspaceQuery('notes').where({ user_id: userId }).whereNull('deleted_at').select('title', 'content');
  const keys = new Set(existing.map((note) => `${note.title}\u0000${note.content}`));
  const cleaned = notes.filter((note) => (note.title && String(note.title).trim()) || (note.content && String(note.content).trim())).map((note, index) => {
    const title = sanitizeTitle(note.title) || 'Untitled';
    const content = sanitizeNoteContent(note.content || '');
    const tags = Array.isArray(note.tags) ? note.tags.filter((tag) => typeof tag === 'string' && tag.trim()).slice(0, 30) : [];
    return { index, title, content, tags, folderPath: note.folderPath || [], duplicate: keys.has(`${title}\u0000${content}`) };
  });
  return {
    source,
    fileName,
    summary: { notes: cleaned.length, tasks: 0, folders: 0, tags: cleaned.reduce((total, note) => total + note.tags.length, 0), attachments: 0, duplicates: cleaned.filter((note) => note.duplicate).length },
    notes: cleaned.slice(0, MAX_PREVIEW_NOTES).map(({ content, ...note }) => ({ ...note, preview: content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140) })),
    tasks: [],
    _raw: { notes: cleaned },
  };
}

async function parseZipImport(userId, file, zip) {
  const names = Object.keys(zip.files).filter((name) => !zip.files[name].dir);
  const markdownFiles = names.filter((name) => /\.(md|markdown)$/i.test(name) && !name.startsWith('__MACOSX/'));
  const htmlFiles = names.filter((name) => /\.(html|htm)$/i.test(name) && !name.startsWith('__MACOSX/'));
  const csvFiles = names.filter((name) => /\.csv$/i.test(name) && !name.startsWith('__MACOSX/'));
  const hasNotion = names.some((name) => /notion/i.test(name) || /^[0-9a-f]{32}/i.test(path.basename(name)));
  const source = hasNotion ? 'notion' : 'obsidian';
  const notes = [];
  for (const fileName of markdownFiles.slice(0, 2000)) {
    const raw = await zip.files[fileName].async('string');
    const segments = fileName.split('/').filter((part) => part && !part.startsWith('__MACOSX'));
    const title = stripExt(segments[segments.length - 1]).replace(/\s+[0-9a-f]{32}$/i, '').trim();
    const tags = [...raw.matchAll(/(?:^|\s)#([A-Za-z0-9_/-]+)/g)].map((match) => match[1]);
    notes.push({ title, content: convertMarkdown(raw), tags: [...new Set(tags)], folderPath: segments.slice(0, -1) });
  }
  for (const fileName of htmlFiles.slice(0, 2000)) {
    const raw = await zip.files[fileName].async('string');
    const segments = fileName.split('/').filter((part) => part && !part.startsWith('__MACOSX'));
    notes.push({ title: htmlToTextTitle(raw, stripExt(segments[segments.length - 1])), content: sanitizeNoteContent(cleanHtmlDocument(raw)), folderPath: segments.slice(0, -1) });
  }
  for (const fileName of csvFiles.slice(0, 200)) {
    const raw = await zip.files[fileName].async('string');
    const rows = parseCsv(raw);
    if (rows.length < 2) continue;
    const headers = rows[0].map((header) => header.trim().toLowerCase());
    const titleIndex = headers.findIndex((header) => ['title', 'name', 'note'].includes(header));
    const contentIndex = headers.findIndex((header) => ['content', 'body', 'text', 'description'].includes(header));
    for (const row of rows.slice(1)) {
      const title = titleIndex >= 0 ? row[titleIndex] : row[0];
      const content = contentIndex >= 0 ? row[contentIndex] : row.slice(1).join(' ');
      if (String(title || '').trim() || String(content || '').trim()) notes.push({ title: stripExt(title), content: textToHtml(content), folderPath: [stripExt(path.basename(fileName))] });
    }
  }
  if (!notes.length) {
    const hasOneNote = names.some((name) => /\.(one|onepkg)$/i.test(name));
    if (hasOneNote) throw new AppError('Microsoft OneNote (.one/.onepkg) files use a proprietary format and cannot be imported directly. Export the notebook to PDF/DOCX or Markdown first.', 400, 'ONENOTE_UNSUPPORTED');
    throw new AppError('No Markdown, HTML or CSV notes were found in this zip archive', 400, 'IMPORT_EMPTY');
  }
  return parseParsedNotes(userId, source, file.originalname, notes);
}

async function parseImport(userId, file) {
  if (!file) throw new AppError('A file is required in the "file" field', 400, 'FILE_REQUIRED');
  const lower = String(file.originalname || 'import').toLowerCase();
  const ext = path.extname(lower);
  if (!SUPPORTED_EXTENSIONS.includes(ext)) throw new AppError('This file type cannot be imported', 415, 'IMPORT_TYPE_UNSUPPORTED');
  if (ext === '.one' || ext === '.onepkg') throw new AppError('Microsoft OneNote (.one/.onepkg) files use a proprietary format and cannot be imported directly. Export the notebook to PDF/DOCX or Markdown first.', 400, 'ONENOTE_UNSUPPORTED');
  if (ext === '.zip') {
    let zip;
    try { zip = await JSZip.loadAsync(file.buffer); } catch { throw new AppError('The uploaded zip is damaged or not a zip file', 400, 'INVALID_ZIP'); }
    const manifest = zip.file('manifest.json');
    if (manifest) {
      const parsed = await parseBackup(userId, zip);
      return { ...parsed, _zip: zip };
    }
    return parseZipImport(userId, file, zip);
  }
  if (ext === '.json') {
    let parsed;
    try { parsed = JSON.parse(file.buffer.toString('utf8')); } catch { throw new AppError('The uploaded file is not valid JSON', 400, 'INVALID_JSON'); }
    const notes = Array.isArray(parsed) ? parsed : (parsed?.data?.notes ?? parsed?.notes);
    if (!Array.isArray(notes)) throw new AppError('JSON must be an array of notes or an object with a notes array', 400, 'INVALID_FORMAT');
    return parseParsedNotes(userId, 'memospace-notes-json', file.originalname, notes);
  }
  if (ext === '.enex') {
    const xml = file.buffer.toString('utf8');
    const blocks = [...xml.matchAll(/<note>([\s\S]*?)<\/note>/gi)].map((match) => match[1]);
    const notes = blocks.map((block) => {
      const titleMatch = /<title>([\s\S]*?)<\/title>/i.exec(block);
      const contentMatch = /<content>([\s\S]*?)<\/content>/i.exec(block);
      const html = contentMatch ? contentMatch[1].replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '') : '';
      return { title: sanitizeTitle(decodeXml(titleMatch?.[1] || '')) || 'Evernote note', content: sanitizeNoteContent(cleanHtmlDocument(decodeXml(html))), tags: [...block.matchAll(/<tag>([\s\S]*?)<\/tag>/gi)].map((tag) => decodeXml(tag[1]).trim()).filter(Boolean) };
    });
    if (!notes.length) throw new AppError('No notes were found in this Evernote file', 400, 'IMPORT_EMPTY');
    return parseParsedNotes(userId, 'evernote', file.originalname, notes);
  }
  if (ext === '.docx') {
    let text;
    try { text = (await mammoth.extractRawText({ buffer: file.buffer })).value || ''; } catch { throw new AppError('Could not read this .docx file', 400, 'INVALID_DOCX'); }
    return parseParsedNotes(userId, 'docx', file.originalname, [{ title: stripExt(file.originalname), content: textToHtml(text) }]);
  }
  if (ext === '.pdf') {
    let text = '';
    try { const parsed = await extractPdfText(file.buffer); text = parsed.text || ''; } catch { throw new AppError('Could not read this PDF file', 400, 'INVALID_PDF'); }
    if (!text.trim()) throw new AppError('This PDF has no extractable text layer (scanned PDFs need OCR after uploading them to a note).', 400, 'PDF_NO_TEXT');
    return parseParsedNotes(userId, 'pdf', file.originalname, [{ title: stripExt(file.originalname), content: textToHtml(text) }]);
  }
  if (ext === '.csv') {
    const rows = parseCsv(file.buffer.toString('utf8'));
    if (rows.length < 2) throw new AppError('The CSV needs a header row and at least one row', 400, 'IMPORT_EMPTY');
    const headers = rows[0].map((header) => header.trim().toLowerCase());
    const titleIndex = headers.findIndex((header) => ['title', 'name', 'note'].includes(header));
    const contentIndex = headers.findIndex((header) => ['content', 'body', 'text', 'description'].includes(header));
    const notes = rows.slice(1).map((row) => ({ title: titleIndex >= 0 ? row[titleIndex] : row[0], content: textToHtml(contentIndex >= 0 ? row[contentIndex] : row.slice(1).join(' ')) }));
    return parseParsedNotes(userId, 'csv', file.originalname, notes);
  }
  if (ext === '.html' || ext === '.htm') {
    const html = file.buffer.toString('utf8');
    return parseParsedNotes(userId, 'html', file.originalname, [{ title: htmlToTextTitle(html, stripExt(file.originalname)), content: sanitizeNoteContent(cleanHtmlDocument(html)) }]);
  }
  if (ext === '.md' || ext === '.markdown' || ext === '.txt') {
    const raw = file.buffer.toString('utf8');
    const tags = ext === '.txt' ? [] : [...new Set([...raw.matchAll(/(?:^|\s)#([A-Za-z0-9_/-]+)/g)].map((match) => match[1]))];
    return parseParsedNotes(userId, ext === '.txt' ? 'txt' : 'markdown', file.originalname, [{ title: stripExt(file.originalname), content: ext === '.txt' ? textToHtml(raw) : convertMarkdown(raw), tags }]);
  }
  throw new AppError('This file type cannot be imported', 415, 'IMPORT_TYPE_UNSUPPORTED');
}

async function ensureFolderPath(userId, segments) {
  let parentId = null;
  const workspaceId = currentWorkspaceId();
  for (const rawSegment of segments.slice(0, 8)) {
    const name = String(rawSegment || '').trim().slice(0, 80);
    if (!name) continue;
    const query = db('folders').where({ user_id: userId, name, parent_id: parentId });
    if (workspaceId) query.where((builder) => builder.where('workspace_id', workspaceId).orWhereNull('workspace_id'));
    const existing = await query.first();
    if (existing) { parentId = existing.id; continue; }
    const [id] = await db('folders').insert({ user_id: userId, parent_id: parentId, name, workspace_id: workspaceId ?? null });
    parentId = id;
  }
  return parentId;
}

async function attachTags(userId, noteId, tagNames) {
  for (const rawName of [...new Set(tagNames || [])].slice(0, 30)) {
    const name = String(rawName || '').trim().slice(0, 50);
    if (!name) continue;
    let tag = await tagRepository.findByNameForUser(userId, name);
    if (!tag) tag = await tagRepository.create(userId, name, null, null);
    if (tag?.id) await tagRepository.attach(noteId, tag.id);
  }
}

async function applyBackup(userId, parsed) {
  const { data, notes, tasks } = parsed._raw;
  const zip = parsed._zip;
  const workspaceId = currentWorkspaceId();
  const folderMap = new Map();
  for (let pass = 0; pass < 6; pass += 1) {
    for (const folder of data.folders || []) {
      if (folderMap.has(Number(folder.id))) continue;
      const parentId = folder.parent_id ? folderMap.get(Number(folder.parent_id)) ?? null : null;
      if (folder.parent_id && !folderMap.has(Number(folder.parent_id))) continue;
      const query = db('folders').where({ user_id: userId, name: String(folder.name || 'Folder').slice(0, 80), parent_id: parentId });
      if (workspaceId) query.where((builder) => builder.where('workspace_id', workspaceId).orWhereNull('workspace_id'));
      let existing = await query.first();
      if (!existing) {
        const [id] = await db('folders').insert({ user_id: userId, parent_id: parentId, name: String(folder.name || 'Folder').slice(0, 80), color: folder.color ?? null, icon: folder.icon ?? null, pinned: Boolean(folder.pinned), favorite: Boolean(folder.favorite), cover: folder.cover ?? null, workspace_id: workspaceId ?? null });
        folderMap.set(Number(folder.id), id);
      } else folderMap.set(Number(folder.id), existing.id);
    }
  }
  const tagMap = new Map();
  for (const tag of data.tags || []) {
    let existing = await tagRepository.findByNameForUser(userId, tag.name);
    if (!existing) existing = await tagRepository.create(userId, tag.name, tag.color ?? null, null);
    tagMap.set(Number(tag.id), existing.id);
  }
  const noteMap = new Map();
  let importedNotes = 0;
  let skippedNotes = 0;
  const warnings = [];
  for (const note of notes) {
    if (note.duplicate) { skippedNotes += 1; continue; }
    const created = await noteService.create(userId, { title: note.title, content: note.content, color: note.color ?? null, pinned: note.is_pinned, favorite: note.is_favorite });
    importedNotes += 1;
    noteMap.set(Number(note.id), created.id);
    if (note.folder_id && folderMap.has(Number(note.folder_id))) await db('notes').where({ id: created.id }).update({ folder_id: folderMap.get(Number(note.folder_id)) });
    await attachTags(userId, created.id, note.tags.map((tagId) => (data.tags || []).find((tag) => Number(tag.id) === tagId)?.name).filter(Boolean));
  }
  let importedAttachments = 0;
  for (const attachment of data.attachments || []) {
    const noteId = noteMap.get(Number(attachment.note_id));
    if (!noteId) continue;
    const entry = zip.file(attachment.zip_path);
    if (!entry) { warnings.push(`Attachment file missing for ${attachment.original_name}`); continue; }
    try {
      const buffer = await entry.async('nodebuffer');
      await attachmentService.addFile(userId, noteId, { buffer, mimetype: attachment.mime_type, size: buffer.length, originalname: attachment.original_name || `file-${attachment.id}` });
      importedAttachments += 1;
    } catch (error) {
      warnings.push(`Could not import ${attachment.original_name}: ${error.message}`);
    }
  }
  let importedTasks = 0;
  let skippedTasks = 0;
  for (const task of tasks) {
    if (task.duplicate) { skippedTasks += 1; continue; }
    try {
      await taskService.create(userId, {
        title: sanitizeTitle(task.title) || 'Imported task',
        description: task.description || '',
        status: ['pending', 'in_progress', 'completed'].includes(task.status) ? task.status : 'pending',
        priority: ['none', 'low', 'medium', 'high', 'urgent'].includes(task.priority) ? task.priority : 'none',
        due_date: task.due_date || null,
        start_date: task.start_date || null,
        note_id: noteMap.get(Number(task.note_id)) ?? null,
      });
      importedTasks += 1;
    } catch (error) {
      warnings.push(`Could not import task ${task.title}: ${error.message}`);
    }
  }
  if (data.settings && typeof data.settings.aiSuggestionsEnabled === 'boolean') {
    await db('users').where({ id: userId }).update({ ai_suggestions_enabled: data.settings.aiSuggestionsEnabled });
  }
  return {
    imported: { notes: importedNotes, tasks: importedTasks, attachments: importedAttachments, folders: folderMap.size, tags: tagMap.size },
    skipped: { notes: skippedNotes, tasks: skippedTasks },
    warnings,
  };
}

async function applyParsedNotes(userId, parsed) {
  const imported = [];
  let skipped = 0;
  for (const note of parsed._raw.notes) {
    if (note.duplicate) { skipped += 1; continue; }
    const folderId = note.folderPath?.length ? await ensureFolderPath(userId, note.folderPath) : null;
    const created = await noteService.create(userId, { title: note.title, content: note.content });
    if (folderId) await db('notes').where({ id: created.id }).update({ folder_id: folderId });
    if (note.tags?.length) await attachTags(userId, created.id, note.tags);
    imported.push(created.id);
  }
  return { imported: { notes: imported.length, tasks: 0, attachments: 0, folders: 0, tags: 0 }, skipped: { notes: skipped, tasks: 0 }, warnings: [] };
}

async function recordJob(userId, source, fileName, summary, errorMessage = null) {
  const [id] = await db('import_jobs').insert({
    user_id: userId,
    workspace_id: currentWorkspaceId(),
    source,
    file_name: String(fileName || '').slice(0, 255),
    status: errorMessage ? 'failed' : 'completed',
    summary_json: JSON.stringify(summary || {}),
    error_message: errorMessage ? String(errorMessage).slice(0, 1000) : null,
    completed_at: db.fn.now(),
  });
  return id;
}

export const transferService = {
  async exportWorkspace(userId) {
    const result = await buildExport(userId);
    logger.info({ event: 'workspace.exported', userId, ...result.manifest }, 'workspace backup exported');
    return result;
  },

  async previewImport(userId, file) {
    const parsed = await parseImport(userId, file);
    return { source: parsed.source, fileName: file.originalname, summary: parsed.summary, notes: parsed.notes, tasks: parsed.tasks };
  },

  async applyImport(userId, file) {
    let parsed;
    try {
      parsed = await parseImport(userId, file);
      const result = parsed.source === 'memospace-backup' ? await applyBackup(userId, parsed) : await applyParsedNotes(userId, parsed);
      const summary = { source: parsed.source, fileName: file.originalname, ...result };
      const jobId = await recordJob(userId, parsed.source, file.originalname, summary);
      logger.info({ event: 'workspace.imported', userId, jobId, source: parsed.source, ...result.imported }, 'import applied');
      return { jobId, source: parsed.source, ...result };
    } catch (error) {
      await recordJob(userId, parsed?.source || 'unknown', file.originalname, {}, error.message).catch(() => {});
      throw error;
    }
  },

  async listJobs(userId) {
    const rows = await db('import_jobs').where({ user_id: userId }).orderBy('created_at', 'desc').limit(25);
    return rows.map((row) => ({ id: row.id, source: row.source, fileName: row.file_name, status: row.status, summary: row.summary_json ? JSON.parse(row.summary_json) : {}, errorMessage: row.error_message, createdAt: row.created_at }));
  },
};

export default transferService;
