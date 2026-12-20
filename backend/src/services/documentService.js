import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import JSZip from 'jszip';
import { PDFDocument, degrees } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

import { logger } from '../config/logger.js';
import attachmentRepository from '../repositories/attachmentRepository.js';
import documentRepository, { attachmentDto } from '../repositories/documentRepository.js';
import noteRepository from '../repositories/noteRepository.js';
import inboxService from './inboxService.js';
import storageProvider from '../storage/index.js';
import { AppError } from '../utils/AppError.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import {
  fileSpecFor,
  isAllowedFileType,
  matchesFileSignature,
  MAX_GENERAL_FILE_BYTES,
  sanitizeUploadName,
} from './attachmentService.js';

const execFileAsync = promisify(execFile);
const OCR_TIMEOUT_MS = 60_000;
const MAX_OCR_PAGES = 10;

function absolutePathFor(filePath) {
  const target = storageProvider.serveTarget(filePath);
  return path.join(target.rootDir, target.filename);
}

async function ensureAttachment(userId, attachmentId, { mutate = false } = {}) {
  const row = await documentRepository.findAttachment(attachmentId, userId);
  if (!row) throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
  const note = await noteRepository.findById(row.note_id);
  if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  if (note.user_id !== userId) throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
  const workspaceId = currentWorkspaceId();
  if (workspaceId && note.workspace_id !== undefined && note.workspace_id !== null && Number(note.workspace_id) !== Number(workspaceId)) {
    throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
  }
  if (mutate && note.locked) {
    throw new AppError('This note is locked. Unlock it before changing its files.', 423, 'NOTE_LOCKED');
  }
  return { row, note };
}

async function ensureNoteForCreate(userId, noteId) {
  const note = await noteRepository.findById(noteId);
  if (!note || note.user_id !== userId) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  const workspaceId = currentWorkspaceId();
  if (workspaceId && note.workspace_id !== undefined && note.workspace_id !== null && Number(note.workspace_id) !== Number(workspaceId)) {
    throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  }
  if (note.locked) throw new AppError('This note is locked. Unlock it before changing its files.', 423, 'NOTE_LOCKED');
  return note;
}

async function readAttachmentBuffer(row) {
  return readFile(absolutePathFor(row.file_path));
}

async function replaceAttachmentBuffer(userId, row, buffer, { extension, mimeType, originalName }) {
  const saved = await storageProvider.save(buffer, { extension });
  try {
    await documentRepository.createVersion({
      attachmentId: row.id,
      userId,
      filePath: row.file_path,
      originalName: row.original_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
    });
    const updated = await documentRepository.updateAttachmentFile(row.id, userId, {
      filePath: saved.key,
      mimeType,
      sizeBytes: buffer.length,
      originalName,
    });
    return attachmentDto(updated);
  } catch (error) {
    await storageProvider.remove(saved.key);
    throw error;
  }
}

async function extractPdfText(buffer) {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    useWorkerFetch: false,
    isEvalSupported: false,
    useSystemFonts: true,
  });
  const doc = await loadingTask.promise;
  const pages = [];
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => item.str ?? '').join(' ').replace(/\s+/g, ' ').trim());
    page.cleanup();
  }
  await doc.destroy();
  return { text: pages.join('\n\n').trim(), pageCount: doc.numPages };
}

async function runOcrOnImage(filePath) {
  const lang = process.env.OCR_LANG || 'eng';
  const { stdout } = await execFileAsync('tesseract', [filePath, 'stdout', '-l', lang], { timeout: OCR_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 });
  return String(stdout ?? '').trim();
}

async function extractOcr(row) {
  const sourcePath = absolutePathFor(row.file_path);
  if (row.mime_type.startsWith('image/')) {
    const text = await runOcrOnImage(sourcePath);
    return { text, pageCount: 1, source: 'ocr' };
  }
  if (row.mime_type === 'application/pdf') {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'memo-ocr-'));
    try {
      const prefix = path.join(dir, 'page');
      await execFileAsync('pdftoppm', ['-png', '-r', '150', '-f', '1', '-l', String(MAX_OCR_PAGES), sourcePath, prefix], { timeout: OCR_TIMEOUT_MS, maxBuffer: 10 * 1024 * 1024 });
      const files = (await readdir(dir)).filter((name) => name.endsWith('.png')).sort();
      const pages = [];
      for (const file of files) {
        pages.push(await runOcrOnImage(path.join(dir, file)));
      }
      return { text: pages.join('\n\n').trim(), pageCount: files.length, source: 'ocr' };
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  throw new AppError('OCR supports PDF files and images only', 400, 'OCR_UNSUPPORTED');
}

function wrapOcrError(error) {
  if (error?.code === 'ENOENT' || /not found/i.test(String(error?.message))) {
    return new AppError('OCR engine (Tesseract/Poppler) is not available on this server', 503, 'OCR_UNAVAILABLE');
  }
  if (error?.killed || error?.code === 'ETIMEDOUT') {
    return new AppError('OCR timed out for this file', 504, 'OCR_TIMEOUT');
  }
  return error;
}

export const documentService = {
  async listFiles(userId, query = {}) {
    const rows = await documentRepository.listAllForUser(userId, {
      category: query.category || undefined,
      search: query.search ? String(query.search).trim().slice(0, 120) : undefined,
      noteId: query.note_id ? Number(query.note_id) : undefined,
    });
    return { files: rows };
  },


  async bulkDownload(userId, payload) {
    const zip = new JSZip();
    for (const id of payload.attachment_ids) {
      const { row } = await ensureAttachment(userId, id);
      const bytes = await readAttachmentBuffer(row);
      const name = row.original_name || `attachment-${row.id}${path.extname(row.file_path) || ''}`;
      zip.file(name, bytes);
    }
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    return { buffer, filename: 'memospace-files.zip' };
  },

  async extractText(userId, attachmentId, payload = {}) {
    const { row } = await ensureAttachment(userId, attachmentId, { mutate: true });
    let result;
    if (row.mime_type === 'application/pdf' && !payload.ocr) {
      const buffer = await readAttachmentBuffer(row);
      const parsed = await extractPdfText(buffer);
      result = { text: parsed.text, pageCount: parsed.pageCount, source: 'pdf' };
    }
    if (!result || (payload.ocr && result.source !== 'pdf' && !result.text)) {
      try {
        result = await extractOcr(row);
      } catch (error) {
        throw wrapOcrError(error);
      }
    }
    if (result.source === 'pdf' && !result.text && payload.ocr) {
      try {
        result = await extractOcr(row);
      } catch (error) {
        throw wrapOcrError(error);
      }
    }
    if (!result || !result.text) {
      throw new AppError('No text could be extracted. Try OCR for scanned documents.', 422, 'TEXT_EMPTY');
    }
    const textRow = await documentRepository.upsertText({
      attachmentId,
      userId,
      content: result.text.slice(0, 500_000),
      source: result.source,
      pageCount: result.pageCount,
    });
    logger.info({ event: 'file.text_extracted', userId, attachmentId, source: result.source }, 'file text extracted');
    return { text: textRow, method: result.source };
  },

  async getText(userId, attachmentId) {
    await ensureAttachment(userId, attachmentId);
    const text = await documentRepository.getText(attachmentId, userId);
    if (!text) throw new AppError('No extracted text yet', 404, 'TEXT_NOT_FOUND');
    return { text };
  },

  async toInbox(userId, attachmentId) {
    const { row } = await ensureAttachment(userId, attachmentId);
    const buffer = await readAttachmentBuffer(row);
    const title = row.original_name || 'File from note';
    const item = await inboxService.uploadFile(userId, {
      buffer,
      mimetype: row.mime_type,
      size: buffer.length,
      originalname: row.original_name || `file-${row.id}`,
    }, title);
    logger.info({ event: 'file.sent_to_inbox', userId, attachmentId, inboxItemId: item.id }, 'file sent to inbox');
    return { inboxItem: item };
  },

  async listAnnotations(userId, attachmentId) {
    await ensureAttachment(userId, attachmentId);
    return { annotations: await documentRepository.listAnnotations(attachmentId, userId) };
  },

  async createAnnotation(userId, attachmentId, payload) {
    await ensureAttachment(userId, attachmentId, { mutate: true });
    const annotation = await documentRepository.createAnnotation({
      attachmentId,
      userId,
      page: payload.page ?? 1,
      type: payload.type ?? 'comment',
      data: payload.data ?? null,
      color: payload.color ?? null,
      comment: payload.comment ?? '',
    });
    return { annotation };
  },

  async updateAnnotation(userId, attachmentId, annotationId, payload) {
    await ensureAttachment(userId, attachmentId, { mutate: true });
    const annotation = await documentRepository.updateAnnotation(annotationId, attachmentId, userId, payload);
    if (!annotation) throw new AppError('Annotation not found', 404, 'ANNOTATION_NOT_FOUND');
    return { annotation };
  },

  async removeAnnotation(userId, attachmentId, annotationId) {
    await ensureAttachment(userId, attachmentId, { mutate: true });
    const removed = await documentRepository.deleteAnnotation(annotationId, attachmentId, userId);
    if (!removed) throw new AppError('Annotation not found', 404, 'ANNOTATION_NOT_FOUND');
    return { id: annotationId };
  },

  async listVersions(userId, attachmentId) {
    await ensureAttachment(userId, attachmentId);
    return { versions: await documentRepository.listVersions(attachmentId, userId) };
  },

  async addVersion(userId, attachmentId, file) {
    const { row } = await ensureAttachment(userId, attachmentId, { mutate: true });
    if (!file) throw new AppError('A file is required in the "file" field', 400, 'FILE_REQUIRED');
    if (file.size > MAX_GENERAL_FILE_BYTES) throw new AppError('Files can be at most 15 MB', 413, 'FILE_TOO_LARGE');
    if (!isAllowedFileType(file.mimetype) || !matchesFileSignature(file.mimetype, file.buffer)) {
      throw new AppError('This file type is not supported, or its contents do not match its type', 415, 'UNSUPPORTED_MEDIA_TYPE');
    }
    const spec = fileSpecFor(file.mimetype);
    if (!spec) throw new AppError('This file type is not supported', 415, 'UNSUPPORTED_MEDIA_TYPE');
    const updated = await replaceAttachmentBuffer(userId, row, file.buffer, {
      extension: spec.extension,
      category: spec.category,
      mimeType: file.mimetype,
      originalName: sanitizeUploadName(file.originalname, `file${spec.extension}`),
    });
    return { attachment: updated };
  },

  async restoreVersion(userId, attachmentId, versionId) {
    const { row } = await ensureAttachment(userId, attachmentId, { mutate: true });
    const version = await documentRepository.findVersionRaw(attachmentId, versionId, userId);
    if (!version) throw new AppError('Version not found', 404, 'VERSION_NOT_FOUND');
    await documentRepository.createVersion({
      attachmentId,
      userId,
      filePath: row.file_path,
      originalName: row.original_name,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
    });
    const updated = await documentRepository.updateAttachmentFile(attachmentId, userId, {
      filePath: version.file_path,
      mimeType: version.mime_type,
      sizeBytes: version.size_bytes,
      originalName: version.original_name,
    });
    await documentRepository.deleteVersion(versionId, attachmentId, userId);
    return { attachment: attachmentDto(updated) };
  },

  async mergePdfs(userId, payload) {
    const noteId = Number(payload.note_id);
    await ensureNoteForCreate(userId, noteId);
    const ids = [...new Set(payload.attachment_ids)];
    const rows = [];
    for (const id of ids) {
      const { row } = await ensureAttachment(userId, id, { mutate: true });
      if (row.mime_type !== 'application/pdf') throw new AppError('Only PDF files can be merged', 400, 'NOT_PDF');
      rows.push(row);
    }
    const merged = await PDFDocument.create();
    for (const row of rows) {
      const doc = await PDFDocument.load(await readAttachmentBuffer(row));
      const copied = await merged.copyPages(doc, doc.getPageIndices());
      copied.forEach((page) => merged.addPage(page));
    }
    const bytes = Buffer.from(await merged.save());
    const saved = await storageProvider.save(bytes, { extension: '.pdf' });
    const rawName = sanitizeUploadName(payload.name, 'merged.pdf');
    const name = rawName.toLowerCase().endsWith('.pdf') ? rawName : `${rawName}.pdf`;
    try {
      const created = await attachmentRepository.create({
        noteId,
        userId,
        filePath: saved.key,
        mimeType: 'application/pdf',
        sizeBytes: bytes.length,
        originalName: name,
        fileCategory: 'pdf',
      });
      return { attachment: attachmentDto(created) };
    } catch (error) {
      await storageProvider.remove(saved.key);
      throw error;
    }
  },

  async splitPdf(userId, attachmentId, payload) {
    const { row } = await ensureAttachment(userId, attachmentId, { mutate: true });
    if (row.mime_type !== 'application/pdf') throw new AppError('Only PDF files can be split', 400, 'NOT_PDF');
    const source = await PDFDocument.load(await readAttachmentBuffer(row));
    const total = source.getPageCount();
    const base = (row.original_name || 'document').replace(/\.pdf$/i, '');
    const created = [];
    for (const pageNumber of payload.pages) {
      if (pageNumber < 1 || pageNumber > total) throw new AppError(`Page ${pageNumber} is outside this PDF (1–${total})`, 400, 'PAGE_OUT_OF_RANGE');
      const single = await PDFDocument.create();
      const [copied] = await single.copyPages(source, [pageNumber - 1]);
      single.addPage(copied);
      const bytes = Buffer.from(await single.save());
      const saved = await storageProvider.save(bytes, { extension: '.pdf' });
      try {
        const newRow = await attachmentRepository.create({
          noteId: row.note_id,
          userId,
          filePath: saved.key,
          mimeType: 'application/pdf',
          sizeBytes: bytes.length,
          originalName: `${base}-page-${pageNumber}.pdf`,
          fileCategory: 'pdf',
        });
        created.push(attachmentDto(newRow));
      } catch (error) {
        await storageProvider.remove(saved.key);
        throw error;
      }
    }
    return { attachments: created };
  },

  async rotatePdf(userId, attachmentId, payload) {
    const { row } = await ensureAttachment(userId, attachmentId, { mutate: true });
    if (row.mime_type !== 'application/pdf') throw new AppError('Only PDF files can be rotated', 400, 'NOT_PDF');
    const doc = await PDFDocument.load(await readAttachmentBuffer(row));
    const pages = doc.getPages();
    const selected = payload.pages?.length ? new Set(payload.pages) : null;
    pages.forEach((page, index) => {
      if (selected && !selected.has(index + 1)) return;
      const current = page.getRotation().angle;
      page.setRotation(degrees((current + payload.angle) % 360));
    });
    const bytes = Buffer.from(await doc.save());
    const updated = await replaceAttachmentBuffer(userId, row, bytes, {
      extension: '.pdf',
      category: 'pdf',
      mimeType: 'application/pdf',
      originalName: row.original_name || 'document.pdf',
    });
    return { attachment: updated };
  },
};

export default documentService;

export { extractPdfText };
