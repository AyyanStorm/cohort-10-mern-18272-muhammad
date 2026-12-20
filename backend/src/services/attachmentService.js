import path from 'node:path';

import attachmentRepository from '../repositories/attachmentRepository.js';
import noteRepository from '../repositories/noteRepository.js';
import storageProvider from '../storage/index.js';
import { AppError } from '../utils/AppError.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';

// Extensions are chosen from the validated MIME type, never from the client's
// filename — so an uploaded name can't smuggle a path or another extension.
const MIME_EXTENSIONS = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const SIGNATURES = {
  'image/jpeg': (buffer) => buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  'image/png': (buffer) =>
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (buffer) =>
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP',
  'application/pdf': (buffer) => buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-',
  'application/zip': (buffer) => buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': (buffer) =>
    buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b,
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': (buffer) =>
    buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b,
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': (buffer) =>
    buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b,
  'text/plain': (buffer) => buffer.length > 0 && !buffer.includes(0),
  'text/csv': (buffer) => buffer.length > 0 && !buffer.includes(0),
  'text/markdown': (buffer) => buffer.length > 0 && !buffer.includes(0),
  'application/json': (buffer) => buffer.length > 0 && !buffer.includes(0),
  'audio/mpeg': (buffer) =>
    buffer.length >= 3 &&
    (buffer.subarray(0, 3).toString('ascii') === 'ID3' || (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0)),
  'audio/mp4': (buffer) =>
    buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp',
  'audio/webm': (buffer) => buffer.length >= 4 && buffer.subarray(0, 4).toString('hex') === '1a45dfa3',
  'audio/wav': (buffer) =>
    buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WAVE',
  'audio/ogg': (buffer) => buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS',
  'video/mp4': (buffer) =>
    buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp',
};

const FILE_TYPES = {
  'application/pdf': { extension: '.pdf', category: 'pdf' },
  'application/zip': { extension: '.zip', category: 'archive' },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    extension: '.docx',
    category: 'document',
  },
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': {
    extension: '.xlsx',
    category: 'spreadsheet',
  },
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': {
    extension: '.pptx',
    category: 'presentation',
  },
  'text/plain': { extension: '.txt', category: 'text' },
  'text/csv': { extension: '.csv', category: 'text' },
  'text/markdown': { extension: '.md', category: 'text' },
  'application/json': { extension: '.json', category: 'text' },
  'audio/mpeg': { extension: '.mp3', category: 'audio' },
  'audio/mp4': { extension: '.m4a', category: 'audio' },
  'audio/webm': { extension: '.webm', category: 'audio' },
  'audio/wav': { extension: '.wav', category: 'audio' },
  'audio/ogg': { extension: '.ogg', category: 'audio' },
  'video/mp4': { extension: '.mp4', category: 'video' },
};

/** Every MIME type accepted by the general file attachment endpoint. */
export const ALLOWED_FILE_MIMES = new Set([
  ...Object.keys(MIME_EXTENSIONS),
  ...Object.keys(FILE_TYPES),
]);

export const MAX_GENERAL_FILE_BYTES = 15 * 1024 * 1024;

export function fileSpecFor(mimeType) {
  if (FILE_TYPES[mimeType]) return FILE_TYPES[mimeType];
  if (MIME_EXTENSIONS[mimeType]) {
    return { extension: MIME_EXTENSIONS[mimeType], category: 'image' };
  }
  return null;
}

export function sanitizeUploadName(name, fallback) {
  return sanitizeOriginalName(name, fallback);
}

export function isAllowedImageType(mimeType) {
  return Object.prototype.hasOwnProperty.call(MIME_EXTENSIONS, mimeType);
}

export function isAllowedFileType(mimeType) {
  return ALLOWED_FILE_MIMES.has(mimeType);
}

/** The bytes must really be the image type the client claimed (or 415). */
export function matchesImageSignature(mimeType, buffer) {
  const check = SIGNATURES[mimeType];
  return typeof check === 'function' && check(buffer);
}

export function matchesFileSignature(mimeType, buffer) {
  const check = SIGNATURES[mimeType];
  return typeof check === 'function' && check(buffer);
}

function sanitizeOriginalName(name, fallback) {
  const base = path.basename(String(name || '').replace(/\\/g, '/'));
  const cleaned = Array.from(base)
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .trim();
  if (!cleaned) return fallback;
  return Array.from(cleaned).slice(0, 200).join('');
}

function toPublicAttachment(row) {
  return {
    id: row.id,
    noteId: row.note_id,
    url: `/api/attachments/${row.id}`,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    category: row.file_category || 'image',
    name: row.original_name || null,
    createdAt: row.created_at,
  };
}

async function ensureOwnedNote(userId, noteId) {
  const note = await noteRepository.findById(noteId);
  if (!note || note.user_id !== userId) {
    throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  }
  const workspaceId = currentWorkspaceId();
  if (
    workspaceId &&
    note.workspace_id !== undefined &&
    note.workspace_id !== null &&
    Number(note.workspace_id) !== Number(workspaceId)
  ) {
    throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  }
  if (note.locked) {
    throw new AppError('This note is locked. Unlock it before changing its files.', 423, 'NOTE_LOCKED');
  }
  return note;
}

export const attachmentService = {
  async add(userId, noteId, file) {
    await ensureOwnedNote(userId, noteId);

    if (!file) {
      throw new AppError('An image is required in the "image" field', 400, 'FILE_REQUIRED');
    }
    if (!isAllowedImageType(file.mimetype) || !matchesImageSignature(file.mimetype, file.buffer)) {
      throw new AppError(
        'Only JPEG, PNG and WebP images are allowed',
        415,
        'UNSUPPORTED_MEDIA_TYPE',
      );
    }

    const saved = await storageProvider.save(file.buffer, { extension: MIME_EXTENSIONS[file.mimetype] });

    try {
      const row = await attachmentRepository.create({
        noteId,
        userId,
        filePath: saved.key,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        originalName: sanitizeOriginalName(file.originalname, `image${MIME_EXTENSIONS[file.mimetype]}`),
        fileCategory: 'image',
      });
      return toPublicAttachment(row);
    } catch (error) {
      // Do not leave an orphan on disk if the metadata insert failed.
      await storageProvider.remove(saved.key);
      throw error;
    }
  },

  async addFile(userId, noteId, file) {
    await ensureOwnedNote(userId, noteId);

    if (!file) {
      throw new AppError('A file is required in the "file" field', 400, 'FILE_REQUIRED');
    }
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

    const spec = FILE_TYPES[file.mimetype] || {
      extension: MIME_EXTENSIONS[file.mimetype],
      category: 'image',
    };
    const saved = await storageProvider.save(file.buffer, { extension: spec.extension });

    try {
      const row = await attachmentRepository.create({
        noteId,
        userId,
        filePath: saved.key,
        mimeType: file.mimetype,
        sizeBytes: file.size,
        originalName: sanitizeOriginalName(file.originalname, `file${spec.extension}`),
        fileCategory: spec.category,
      });
      return toPublicAttachment(row);
    } catch (error) {
      await storageProvider.remove(saved.key);
      throw error;
    }
  },

  async listForNote(userId, noteId) {
    await ensureOwnedNote(userId, noteId);
    const rows = await attachmentRepository.listForNote(noteId, userId);
    return rows.map(toPublicAttachment);
  },

  async removeForUser(userId, attachmentId) {
    const row = await attachmentRepository.findForUser(attachmentId, userId);
    if (!row) {
      throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
    }
    const note = await noteRepository.findById(row.note_id);
    const workspaceId = currentWorkspaceId();
    if (
      workspaceId &&
      note?.workspace_id !== undefined &&
      note?.workspace_id !== null &&
      Number(note.workspace_id) !== Number(workspaceId)
    ) {
      throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
    }
    if (note?.locked) {
      throw new AppError('This note is locked. Unlock it before changing its files.', 423, 'NOTE_LOCKED');
    }
    await attachmentRepository.deleteForUser(attachmentId, userId);
    await storageProvider.remove(row.file_path);
    return { id: attachmentId };
  },

  async getForUser(userId, attachmentId) {
    const row = await attachmentRepository.findForUser(attachmentId, userId);
    if (!row) {
      // 404 for both missing and someone else's file: existence is not leaked.
      throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
    }
    const note = await noteRepository.findById(row.note_id);
    const workspaceId = currentWorkspaceId();
    if (
      workspaceId &&
      note?.workspace_id !== undefined &&
      note?.workspace_id !== null &&
      Number(note.workspace_id) !== Number(workspaceId)
    ) {
      throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
    }
    if (note?.locked) {
      throw new AppError('This note is locked. Unlock it before viewing its files.', 423, 'NOTE_LOCKED');
    }
    const target = storageProvider.serveTarget(row.file_path);
    return {
      filename: target.filename,
      rootDir: target.rootDir,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      originalName: row.original_name || null,
      category: row.file_category || 'image',
    };
  },

  /** Best-effort removal of a note's files; used after the note row is deleted. */
  async removeFilesForNote(noteId) {
    const files = await attachmentRepository.listFilesForNote(noteId);
    await Promise.all(files.map((file) => storageProvider.remove(file.file_path)));
  },
};

export default attachmentService;
