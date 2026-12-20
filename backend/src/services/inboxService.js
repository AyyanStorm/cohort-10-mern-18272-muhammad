import { logger } from '../config/logger.js';
import attachmentRepository from '../repositories/attachmentRepository.js';
import inboxRepository, { toDto as toInboxDto } from '../repositories/inboxRepository.js';
import storageProvider from '../storage/index.js';
import { assertWithinStorageQuota } from './storageQuotaService.js';
import { emitToUser } from '../sockets/emitter.js';
import noteService from './noteService.js';
import taskService from './taskService.js';
import {
  MAX_GENERAL_FILE_BYTES,
  fileSpecFor,
  isAllowedFileType,
  matchesFileSignature,
  sanitizeUploadName,
} from './attachmentService.js';
import { AppError } from '../utils/AppError.js';

function cleanText(value, max) {
  if (value === undefined || value === null) return '';
  return String(value).trim().slice(0, max);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function plainTextToHtml(value) {
  const lines = String(value ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';
  return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join('');
}

function deriveTitle(item) {
  const title = cleanText(item.title, 255);
  if (title) return title;
  if (item.type === 'link' && item.url) return item.url.slice(0, 255);
  if (item.type === 'file' && item.file_name) return item.file_name.slice(0, 255);
  const firstLine = cleanText(item.content, 255).split(/\r?\n/)[0];
  if (firstLine) return firstLine.slice(0, 255);
  return item.type === 'task' ? 'Inbox task' : item.type === 'idea' ? 'Quick idea' : 'Inbox note';
}

function noteContentFor(item) {
  const parts = [];
  if (item.type === 'link' && item.url) {
    const safeUrl = escapeHtml(item.url);
    parts.push(
      `<p><a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeUrl}</a></p>`,
    );
  }
  if (item.type === 'file' && item.file_name) {
    parts.push(`<p>Attached file: ${escapeHtml(item.file_name)}</p>`);
  }
  const body = plainTextToHtml(item.content);
  if (body) parts.push(body);
  return parts.join('') || '<p></p>';
}

function ensureItem(row) {
  if (!row) throw new AppError('Inbox item not found', 404, 'INBOX_ITEM_NOT_FOUND');
  return row;
}

function validatePendingContent(item, { title, content, url }) {
  const cleanTitle = cleanText(title, 255);
  const cleanContent = cleanText(content, 10000);
  const cleanUrl = cleanText(url, 2048);
  if (item.type === 'link' && !cleanUrl) {
    throw new AppError('A link needs an http(s) URL', 400, 'INBOX_LINK_URL_REQUIRED');
  }
  if (item.type === 'task' && !cleanTitle) {
    throw new AppError('A task capture needs a title', 400, 'INBOX_TITLE_REQUIRED');
  }
  if (item.type === 'note' && !cleanTitle && !cleanContent) {
    throw new AppError('A note capture needs a title or some text', 400, 'INBOX_CONTENT_REQUIRED');
  }
  if (item.type === 'idea' && !cleanTitle && !cleanContent) {
    throw new AppError('An idea needs some text', 400, 'INBOX_CONTENT_REQUIRED');
  }
  return { title: cleanTitle, content: cleanContent, url: cleanUrl || null };
}

async function toPublicItem(row) {
  if (!row) return null;
  return toInboxDto(row);
}

async function list(userId, query = {}) {
  const page = Math.max(1, Number(query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
  const { items, total } = await inboxRepository.listForUser(userId, {
    status: query.status ?? 'pending',
    type: query.type,
    search: query.search,
    page,
    limit,
  });
  const pages = Math.max(1, Math.ceil(total / limit));
  return {
    items,
    pagination: { page, limit, total, pages, hasMore: page < pages },
  };
}

async function counts(userId) {
  const data = await inboxRepository.countsForUser(userId);
  // Also expose the pending count at the top level for compact badges.
  return { ...data, pending: data.pending ?? 0 };
}

async function create(userId, payload) {
  const item = {
    type: payload.type,
    title: cleanText(payload.title, 255),
    content: cleanText(payload.content, 10000),
    url: cleanText(payload.url, 2048),
  };
  if (item.type === 'link' && !/^https?:\/\//i.test(item.url)) {
    throw new AppError('A link needs an http(s) URL', 400, 'INBOX_LINK_URL_REQUIRED');
  }
  const checked = validatePendingContent(item, item);
  const row = await inboxRepository.create({ userId, ...item, ...checked });
  const dto = await toPublicItem(row);
  emitToUser(userId, 'inbox:updated', { item: dto });
  return dto;
}

async function uploadFile(userId, file, rawTitle = '') {
  if (!file) throw new AppError('A file is required in the "file" field', 400, 'FILE_REQUIRED');
  if (file.size > MAX_GENERAL_FILE_BYTES) {
    throw new AppError('Files can be at most 15 MB', 413, 'FILE_TOO_LARGE');
  }
  if (!isAllowedFileType(file.mimetype) || !matchesFileSignature(file.mimetype, file.buffer)) {
    throw new AppError(
      'This file type is not supported, or its contents do not match its type',
      415,
      'UNSUPPORTED_MEDIA_TYPE',
    );
  }
  const spec = fileSpecFor(file.mimetype);
  if (!spec) {
    throw new AppError('This file type is not supported', 415, 'UNSUPPORTED_MEDIA_TYPE');
  }
  await assertWithinStorageQuota(userId, file.size);
  const originalName = sanitizeUploadName(file.originalname, `file${spec.extension}`);
  const saved = await storageProvider.save(file.buffer, { extension: spec.extension });
  const title = cleanText(rawTitle, 255) || originalName.slice(0, 255);
  try {
    const row = await inboxRepository.create({
      userId,
      type: 'file',
      title,
      fileName: originalName,
      filePath: saved.key,
      fileMime: file.mimetype,
      fileSize: file.size,
      fileCategory: spec.category,
    });
    const dto = await toPublicItem(row);
    emitToUser(userId, 'inbox:updated', { item: dto });
    logger.info({ event: 'inbox.file_captured', userId, itemId: dto.id }, 'inbox file captured');
    return dto;
  } catch (error) {
    await storageProvider.remove(saved.key);
    throw error;
  }
}

async function get(userId, id) {
  const row = ensureItem(await inboxRepository.findByIdForUser(id, userId));
  return toInboxDto(row);
}

async function update(userId, id, payload) {
  const existing = ensureItem(await inboxRepository.findByIdForUser(id, userId));
  if (existing.status !== 'pending') {
    throw new AppError('Organized inbox items cannot be edited', 409, 'INBOX_ALREADY_ORGANIZED');
  }
  const next = {
    title: payload.title !== undefined ? payload.title : existing.title,
    content: payload.content !== undefined ? payload.content : existing.content,
    url: payload.url !== undefined ? payload.url : existing.url,
  };
  const checked = validatePendingContent(existing, next);
  const patch = { ...checked, url: checked.url ?? null };
  if (existing.type === 'file') {
    // Files keep their uploaded bytes; only the display label can change.
    patch.url = existing.url ?? null;
  }
  const row = await inboxRepository.update(id, userId, patch);
  const dto = toInboxDto(row);
  emitToUser(userId, 'inbox:updated', { item: dto });
  return dto;
}

async function organize(userId, id, payload) {
  const existing = ensureItem(await inboxRepository.findByIdForUser(id, userId));
  if (existing.status === 'organized') {
    throw new AppError('This inbox item is already organized', 409, 'INBOX_ALREADY_ORGANIZED');
  }
  const target = payload.target;
  const folder = typeof payload.folder === 'string' ? payload.folder.trim() : '';
  const title = deriveTitle(existing);

  if (target === 'task') {
    if (existing.type === 'file') {
      throw new AppError('Files can only be saved as notes', 400, 'INBOX_FILE_REQUIRES_NOTE');
    }
    const description =
      existing.type === 'link' && existing.url
        ? [existing.url, existing.content].filter(Boolean).join('\n')
        : existing.content ?? '';
    const task = await taskService.create(userId, {
      title: title.slice(0, 255),
      description,
      status: 'pending',
      priority: payload.priority ?? 'none',
      due_date: payload.due_date || null,
    });
    const row = await inboxRepository.update(id, userId, {
      status: 'organized',
      organized_target: 'task',
      organized_id: task.id,
      organized_at: new Date(),
    });
    const item = toInboxDto(row);
    emitToUser(userId, 'inbox:updated', { item });
    logger.info(
      { event: 'inbox.organized', userId, itemId: id, target: 'task', targetId: task.id },
      'inbox item organized as task',
    );
    return { item, target: { type: 'task', id: task.id, title: task.title } };
  }

  let createdNote;
  let uploadedFile = null;
  if (existing.type === 'file') {
    if (!existing.file_path) {
      throw new AppError('This inbox file is no longer available', 404, 'INBOX_FILE_NOT_FOUND');
    }
    uploadedFile = existing;
  }

  createdNote = await noteService.create(userId, {
    title,
    content: noteContentFor(existing),
    folder: folder || undefined,
  });

  if (uploadedFile) {
    await attachmentRepository.create({
      noteId: createdNote.id,
      userId,
      filePath: uploadedFile.file_path,
      mimeType: uploadedFile.file_mime || 'application/octet-stream',
      sizeBytes: uploadedFile.file_size || 0,
      originalName: uploadedFile.file_name || title,
      fileCategory: uploadedFile.file_category || 'document',
    });
  }

  const patch = {
    status: 'organized',
    organized_target: 'note',
    organized_id: createdNote.id,
    organized_at: new Date(),
  };
  if (uploadedFile) patch.file_path = null;
  const row = await inboxRepository.update(id, userId, patch);
  const item = toInboxDto(row);
  emitToUser(userId, 'inbox:updated', { item });
  logger.info(
    { event: 'inbox.organized', userId, itemId: id, target: 'note', targetId: createdNote.id },
    'inbox item organized as note',
  );
  return {
    item,
    target: { type: 'note', id: createdNote.id, title: createdNote.title },
  };
}

async function getFileForUser(userId, id) {
  const row = ensureItem(await inboxRepository.findByIdForUser(id, userId));
  if (!row.file_path) {
    throw new AppError('Inbox file not found', 404, 'INBOX_FILE_NOT_FOUND');
  }
  const target = storageProvider.serveTarget(row.file_path);
  return {
    filename: target.filename,
    rootDir: target.rootDir,
    mimeType: row.file_mime || 'application/octet-stream',
    originalName: row.file_name || null,
    category: row.file_category || 'document',
  };
}

async function remove(userId, id) {
  const existing = ensureItem(await inboxRepository.findByIdForUser(id, userId));
  await inboxRepository.remove(id, userId);
  // A file that has been attached to a note is owned by that note attachment row.
  if (existing.file_path) {
    await storageProvider.remove(existing.file_path);
  }
  emitToUser(userId, 'inbox:updated', { deletedId: id });
  return { id };
}

export const inboxService = {
  list,
  counts,
  create,
  uploadFile,
  get,
  update,
  organize,
  getFileForUser,
  remove,
};

export default inboxService;
