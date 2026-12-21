import { db } from '../config/db.js';
import { assertWithinStorageQuota } from '../services/storageQuotaService.js';

const COLUMNS = [
  'id',
  'note_id',
  'user_id',
  'file_path',
  'mime_type',
  'size_bytes',
  'original_name',
  'file_category',
  'created_at',
];

export const attachmentRepository = {
  async create({ noteId, userId, filePath, mimeType, sizeBytes, originalName = null, fileCategory = 'image' }) {
    await assertWithinStorageQuota(userId, sizeBytes);
    const [id] = await db('note_attachments').insert({
      note_id: noteId,
      user_id: userId,
      file_path: filePath,
      mime_type: mimeType,
      size_bytes: sizeBytes,
      original_name: originalName,
      file_category: fileCategory,
    });
    return db('note_attachments').select(COLUMNS).where({ id }).first();
  },

  async findForUser(id, userId) {
    return db('note_attachments')
      .select(COLUMNS)
      .where({ id, user_id: userId })
      .first();
  },

  async listForNote(noteId, userId) {
    return db('note_attachments')
      .select(COLUMNS)
      .where({ note_id: noteId, user_id: userId })
      .orderBy('created_at', 'desc')
      .orderBy('id', 'desc');
  },

  async deleteForUser(id, userId) {
    return db('note_attachments').where({ id, user_id: userId }).del();
  },

  async listFilesForNote(noteId) {
    return db('note_attachments').select('file_path').where({ note_id: noteId });
  },
};

export default attachmentRepository;
