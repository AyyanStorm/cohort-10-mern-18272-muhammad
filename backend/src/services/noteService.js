import { logger } from '../config/logger.js';
import aiRepository, { toAiSuggestions } from '../repositories/aiRepository.js';
import noteRepository from '../repositories/noteRepository.js';
import { enqueueForNote } from './aiSuggestions.js';
import { emitToUser } from '../sockets/emitter.js';
import { AppError } from '../utils/AppError.js';
import { contentHash } from '../utils/contentHash.js';
import { sanitizeNoteContent, sanitizeTitle } from '../utils/sanitize.js';

// AI enrichment must never break a save: a queueing failure is logged and the
// note is returned as normal.
async function queueSuggestions(noteId, userId) {
  try {
    await enqueueForNote(noteId, userId);
  } catch (error) {
    logger.error({ event: 'ai.enqueue_failed', noteId, userId, err: error }, 'could not queue ai job');
  }
}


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

    const pages = Math.max(1, Math.ceil(total / limit));
    const hasMore = page < pages;

    return {
      notes: rows,
      // `total` and `hasMore` are also mirrored at the top level so a client can
      // page without reading the pagination block. Every existing field keeps
      // its old name and meaning.
      total,
      hasMore,
      pagination: { page, limit, total, pages, hasMore },
    };
  },

  async get(userId, noteId) {
    const note = ensureOwnership(await noteRepository.findById(noteId), userId);
    const aiRow = await aiRepository.findSuggestions(note.id);

    return {
      ...note,
      aiSuggestions: aiRow ? toAiSuggestions(aiRow) : { title: '', tags: [], folder: '', status: 'disabled' },
    };
  },

  async create(userId, { title, content, folder }) {
    const folderName = typeof folder === 'string' ? folder.trim() : '';
    const folderId = folderName ? await aiRepository.ensureFolder(userId, folderName) : null;

    const cleanTitle = sanitizeTitle(title);
    const cleanContent = sanitizeNoteContent(content);

    const note = await noteRepository.create({
      userId,
      title: cleanTitle,
      content: cleanContent,
      folderId,
      contentHash: contentHash(cleanTitle, cleanContent),
    });

    logger.info({ event: 'note.created', userId, noteId: note.id }, 'note created');
    emitToUser(userId, 'note:created', { note });
    await queueSuggestions(note.id, userId);
    return note;
  },

  async update(userId, noteId, payload) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);

    const patch = {};
    if (payload.title !== undefined) patch.title = sanitizeTitle(payload.title);
    if (payload.content !== undefined) patch.content = sanitizeNoteContent(payload.content);
    if (payload.folder !== undefined) {
      const folderName = typeof payload.folder === 'string' ? payload.folder.trim() : '';
      patch.folder_id = folderName ? await aiRepository.ensureFolder(userId, folderName) : null;
    }

    if (Object.keys(patch).length === 0) {
      throw new AppError('No fields to update', 400, 'NO_FIELDS');
    }

    // The fingerprint covers exactly what the AI would read, so a save that only
    // moves a note into a folder (or re-sends identical text) costs nothing.
    const nextTitle = patch.title !== undefined ? patch.title : existing.title;
    const nextContent = patch.content !== undefined ? patch.content : existing.content;
    const nextHash = contentHash(nextTitle, nextContent);
    const storedHash = await noteRepository.hashForUser(existing.id, userId);
    const textChanged = storedHash !== nextHash;
    patch.content_hash = nextHash;

    // Stale suggestions belong to the old text; clear them when the body changes.
    const contentChanged = patch.content !== undefined && patch.content !== existing.content;
    if (contentChanged) {
      patch.ai_title = null;
      patch.ai_tags = null;
      patch.ai_folder_suggestion = null;
      patch.ai_status = 'disabled';
    }

    const note = await noteRepository.updateForUser(existing.id, userId, patch);
    logger.info({ event: 'note.updated', userId, noteId: existing.id }, 'note updated');
    emitToUser(userId, 'note:updated', { note });
    if (textChanged) await queueSuggestions(note.id, userId);
    return note;
  },

  async remove(userId, noteId) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);

    await noteRepository.deleteForUser(existing.id, userId);
    logger.info({ event: 'note.deleted', userId, noteId: existing.id }, 'note deleted');
    emitToUser(userId, 'note:deleted', { id: existing.id });
  },

  async exportNotes(userId) {
    const notes = await noteRepository.allForUser(userId);
    logger.info({ event: 'note.exported', userId, count: notes.length }, 'notes exported');

    return {
      exportedAt: new Date().toISOString(),
      version: 1,
      notes: notes.map(({ id, title, content, created_at, updated_at }) => ({
        id,
        title,
        content,
        created_at,
        updated_at,
      })),
    };
  },

  async importNotes(userId, rawNotes) {
    const existing = await noteRepository.allForUser(userId);
    const seen = new Set(existing.map((note) => `${note.title}\u0000${note.content}`));

    const accepted = [];
    const errors = [];
    let skipped = 0;

    rawNotes.forEach((item, index) => {
      const title = sanitizeTitle(item.title);
      if (!title) {
        errors.push({ index, message: 'title is required' });
        return;
      }

      const content = sanitizeNoteContent(item.content || '');
      const key = `${title}\u0000${content}`;
      if (seen.has(key)) {
        skipped += 1;
        return;
      }

      seen.add(key);
      accepted.push({ title, content });
    });

    const created = await noteRepository.insertMany(userId, accepted);
    created.forEach((note) => emitToUser(userId, 'note:created', { note }));

    logger.info(
      { event: 'note.imported', userId, imported: created.length, skipped, failed: errors.length },
      'notes imported',
    );

    return { imported: created.length, skipped, errors };
  },
};

export default noteService;
