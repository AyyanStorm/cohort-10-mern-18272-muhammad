import { logger } from '../config/logger.js';
import noteRepository from '../repositories/noteRepository.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeNoteContent, sanitizeTitle } from '../utils/sanitize.js';

function ensureOwnership(note, userId) {
  if (!note) {
    throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  }
  if (note.user_id !== userId) {
    throw new AppError('You do not have access to this note', 403, 'NOTE_FORBIDDEN');
  }
  return note;
}

export const noteService = {
  async list(userId, query) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));

    const { rows, total } = await noteRepository.listForUser(userId, {
      ...query,
      page,
      limit,
    });

    return {
      notes: rows,
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    };
  },

  async get(userId, noteId) {
    const note = await noteRepository.findById(noteId);
    return ensureOwnership(note, userId);
  },

  async create(userId, { title, content }) {
    const note = await noteRepository.create({
      userId,
      title: sanitizeTitle(title),
      content: sanitizeNoteContent(content),
    });

    logger.info({ event: 'note.created', userId, noteId: note.id }, 'note created');
    return note;
  },

  async update(userId, noteId, payload) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);

    const patch = {};
    if (payload.title !== undefined) patch.title = sanitizeTitle(payload.title);
    if (payload.content !== undefined) patch.content = sanitizeNoteContent(payload.content);

    if (Object.keys(patch).length === 0) {
      throw new AppError('No fields to update', 400, 'NO_FIELDS');
    }

    const note = await noteRepository.updateForUser(existing.id, userId, patch);
    logger.info({ event: 'note.updated', userId, noteId: existing.id }, 'note updated');
    return note;
  },

  async remove(userId, noteId) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);

    await noteRepository.deleteForUser(existing.id, userId);
    logger.info({ event: 'note.deleted', userId, noteId: existing.id }, 'note deleted');
  },
};

export default noteService;
