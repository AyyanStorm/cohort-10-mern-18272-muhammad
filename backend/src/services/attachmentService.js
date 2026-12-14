import crypto from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import env from '../config/env.js';
import attachmentRepository from '../repositories/attachmentRepository.js';
import noteRepository from '../repositories/noteRepository.js';
import { AppError } from '../utils/AppError.js';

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
};

export function isAllowedImageType(mimeType) {
  return Object.prototype.hasOwnProperty.call(MIME_EXTENSIONS, mimeType);
}

/** The bytes must really be the image type the client claimed (or 415). */
export function matchesImageSignature(mimeType, buffer) {
  const check = SIGNATURES[mimeType];
  return typeof check === 'function' && check(buffer);
}

function toPublicAttachment(row) {
  return {
    id: row.id,
    noteId: row.note_id,
    url: `/api/attachments/${row.id}`,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    createdAt: row.created_at,
  };
}

async function ensureOwnedNote(userId, noteId) {
  const note = await noteRepository.findById(noteId);
  if (!note || note.user_id !== userId) {
    throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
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

    const filename = `${crypto.randomBytes(16).toString('hex')}${MIME_EXTENSIONS[file.mimetype]}`;
    await mkdir(env.uploadDir, { recursive: true });
    const absolutePath = path.join(env.uploadDir, filename);
    await writeFile(absolutePath, file.buffer, { flag: 'wx' });

    try {
      const row = await attachmentRepository.create({
        noteId,
        userId,
        filePath: filename,
        mimeType: file.mimetype,
        sizeBytes: file.size,
      });
      return toPublicAttachment(row);
    } catch (error) {
      // Do not leave an orphan on disk if the metadata insert failed.
      await unlink(absolutePath).catch(() => {});
      throw error;
    }
  },

  async getForUser(userId, attachmentId) {
    const row = await attachmentRepository.findForUser(attachmentId, userId);
    if (!row) {
      // 404 for both missing and someone else's file: existence is not leaked.
      throw new AppError('Attachment not found', 404, 'ATTACHMENT_NOT_FOUND');
    }
    return {
      filename: path.basename(row.file_path),
      rootDir: env.uploadDir,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
    };
  },

  /** Best-effort removal of a note's files; used after the note row is deleted. */
  async removeFilesForNote(noteId) {
    const files = await attachmentRepository.listFilesForNote(noteId);
    await Promise.all(
      files.map((file) =>
        unlink(path.join(env.uploadDir, path.basename(file.file_path))).catch(() => {}),
      ),
    );
  },
};

export default attachmentService;
