import { db } from '../config/db.js';

const COLUMNS = ['id', 'note_id', 'user_id', 'file_path', 'mime_type', 'size_bytes', 'created_at'];

export const attachmentRepository = {
  async create({ noteId, userId, filePath, mimeType, sizeBytes }) {
    const [id] = await db('note_attachments').insert({
      note_id: noteId,
      user_id: userId,
      file_path: filePath,
      mime_type: mimeType,
      size_bytes: sizeBytes,
    });
    return db('note_attachments').select(COLUMNS).where({ id }).first();
  },

  async findForUser(id, userId) {
    return db('note_attachments')
      .select(COLUMNS)
      .where({ id, user_id: userId })
      .first();
  },

  async listFilesForNote(noteId) {
    return db('note_attachments').select('file_path').where({ note_id: noteId });
  },
};

export default attachmentRepository;
