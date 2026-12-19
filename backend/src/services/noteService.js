import { logger } from '../config/logger.js';
import aiRepository, { toAiSuggestions } from '../repositories/aiRepository.js';
import attachmentRepository from '../repositories/attachmentRepository.js';
import attachmentService from './attachmentService.js';
import noteRepository from '../repositories/noteRepository.js';
import tagRepository from '../repositories/tagRepository.js';
import taskRepository from '../repositories/taskRepository.js';
import { enqueueForNote } from './aiSuggestions.js';
import { emitToUser } from '../sockets/emitter.js';
import { AppError } from '../utils/AppError.js';
import { contentHash } from '../utils/contentHash.js';
import { sanitizeNoteContent, sanitizeTitle } from '../utils/sanitize.js';

// Export/import work in batches so a large library never has to fit in memory.
const EXPORT_BATCH_SIZE = 500;
const IMPORT_CHUNK_SIZE = 500;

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
    const tags = note.tags ?? (await tagRepository.tagsForNote(note.id));

    return {
      ...note,
      tags,
      aiSuggestions: aiRow ? toAiSuggestions(aiRow) : { title: '', tags: [], folder: '', status: 'disabled' },
    };
  },

  async create(userId, { title, content, folder, category, pinned = false, favorite = false }) {
    const rawFolder = folder !== undefined ? folder : category;
    const folderName = typeof rawFolder === 'string' ? rawFolder.trim() : '';
    const folderId = folderName ? await aiRepository.ensureFolder(userId, folderName) : null;

    const cleanTitle = sanitizeTitle(title);
    const cleanContent = sanitizeNoteContent(content);

    const note = await noteRepository.create({
      userId,
      title: cleanTitle,
      content: cleanContent,
      folderId,
      contentHash: contentHash(cleanTitle, cleanContent),
      pinned: Boolean(pinned),
      favorite: Boolean(favorite),
    });

    logger.info({ event: 'note.created', userId, noteId: note.id }, 'note created');
    emitToUser(userId, 'note:created', { note });
    await queueSuggestions(note.id, userId);
    return note;
  },

  async update(userId, noteId, payload) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);

    const patch = {};
    let metaChanged = false;
    if (payload.title !== undefined) {
      patch.title = sanitizeTitle(payload.title);
      metaChanged = true;
    }
    if (payload.content !== undefined) {
      patch.content = sanitizeNoteContent(payload.content);
      metaChanged = true;
    }
    const rawFolder =
      payload.folder !== undefined
        ? payload.folder
        : payload.category !== undefined
          ? payload.category
          : undefined;
    if (rawFolder !== undefined) {
      const folderName = typeof rawFolder === 'string' ? rawFolder.trim() : '';
      patch.folder_id = folderName ? await aiRepository.ensureFolder(userId, folderName) : null;
      metaChanged = true;
    }
    if (payload.pinned !== undefined) patch.is_pinned = payload.pinned ? 1 : 0;
    if (payload.favorite !== undefined) patch.is_favorite = payload.favorite ? 1 : 0;
    if (payload.archived !== undefined) {
      patch.archived_at = payload.archived ? new Date() : null;
    }

    if (Object.keys(patch).length === 0) {
      throw new AppError('No fields to update', 400, 'NO_FIELDS');
    }

    // State-only changes (pin/favorite/archive) must not bump updated_at, so a
    // pinned view or Recently Updated order never jumps just from a toggle.
    if (!metaChanged) {
      patch.updated_at = existing.updated_at;
    }

    let textChanged = false;
    if (payload.title !== undefined || payload.content !== undefined) {
      // The fingerprint covers exactly what the AI would read, so a save that
      // only changes state, a folder, or re-sends identical text costs nothing.
      const nextTitle = patch.title !== undefined ? patch.title : existing.title;
      const nextContent = patch.content !== undefined ? patch.content : existing.content;
      const nextHash = contentHash(nextTitle, nextContent);
      const storedHash = await noteRepository.hashForUser(existing.id, userId);
      textChanged = storedHash !== nextHash;
      patch.content_hash = nextHash;
    }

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

  // Soft delete: the note moves to Trash and can be restored. Attachment files
  // are kept until the permanent-delete path runs.
  async remove(userId, noteId) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);
    await noteRepository.softDeleteForUser(existing.id, userId, existing.updated_at);

    const note = await noteRepository.findByIdForUser(existing.id, userId, {
      includeDeleted: true,
    });
    logger.info({ event: 'note.trashed', userId, noteId: existing.id }, 'note moved to trash');
    emitToUser(userId, 'note:updated', { note });
  },

  async restore(userId, noteId) {
    const existing = ensureOwnership(
      await noteRepository.findById(noteId, { includeDeleted: true }),
      userId,
    );

    await noteRepository.restoreForUser(existing.id, userId, existing.updated_at);
    const note = await noteRepository.findByIdForUser(existing.id, userId);
    logger.info({ event: 'note.restored', userId, noteId: existing.id }, 'note restored');
    emitToUser(userId, 'note:updated', { note });
    return note;
  },

  async permanentRemove(userId, noteId) {
    const existing = ensureOwnership(
      await noteRepository.findById(noteId, { includeDeleted: true }),
      userId,
    );

    // Tasks always keep a note link; a note referenced by any task (active,
    // archived or trashed) cannot be permanently deleted until those tasks are
    // removed or relinked. The notes trash UI explains this before calling.
    const linkedTasks = await taskRepository.countForNote(existing.id);
    if (linkedTasks > 0) {
      const noun = linkedTasks === 1 ? 'task is' : 'tasks are';
      throw new AppError(
        `${linkedTasks} ${noun} linked to this note. Remove or relink them before permanently deleting the note.`,
        409,
        'NOTE_HAS_TASKS',
      );
    }

    const attachmentFiles = await attachmentRepository.listFilesForNote(existing.id);
    await noteRepository.deleteForUser(existing.id, userId);
    // Deleting the note cascades the attachment rows; remove the files too.
    if (attachmentFiles.length > 0) await attachmentService.removeFilesForNote(existing.id);
    logger.info({ event: 'note.deleted', userId, noteId: existing.id }, 'note permanently deleted');
    emitToUser(userId, 'note:deleted', { id: existing.id });
  },

  async counts(userId) {
    return { counts: await noteRepository.countsForUser(userId) };
  },

  /**
   * Yields the user's notes in id order, one batch at a time, so the caller can
   * write them straight to the response without ever holding the whole library
   * in memory. Keyset pagination (id > last seen) keeps it stable if the user
   * writes during the export.
   */
  async *iterateExport(userId, batchSize = EXPORT_BATCH_SIZE) {
    let afterId = 0;
    let exported = 0;

    for (;;) {
      const rows = await noteRepository.pageForExport(userId, { afterId, limit: batchSize });
      if (rows.length === 0) break;

      exported += rows.length;
      yield rows;

      afterId = rows[rows.length - 1].id;
      if (rows.length < batchSize) break;
    }

    logger.info({ event: 'note.exported', userId, count: exported }, 'notes exported');
  },

  /**
   * Import in chunks of 500 inside a single transaction: either the whole file
   * lands or nothing does. Per-note validation and de-duplication are unchanged
   * — a note without a title is reported back, a duplicate is skipped.
   */
  async importNotes(userId, rawNotes) {
    const existing = await noteRepository.allForUser(userId);
    const seen = new Set(existing.map((note) => `${note.title}\u0000${note.content}`));

    const errors = [];
    const ids = [];
    let skipped = 0;

    await noteRepository.runInTransaction(async (trx) => {
      let chunk = [];

      const flush = async () => {
        if (chunk.length === 0) return;
        const inserted = await noteRepository.insertChunk(trx, userId, chunk);
        ids.push(...inserted);
        chunk = [];
      };

      for (const [index, item] of rawNotes.entries()) {
        const title = sanitizeTitle(item.title);
        if (!title) {
          errors.push({ index, message: 'title is required' });
          continue;
        }

        const content = sanitizeNoteContent(item.content || '');
        const key = `${title}\u0000${content}`;
        if (seen.has(key)) {
          skipped += 1;
          continue;
        }

        seen.add(key);
        chunk.push({ title, content, contentHash: contentHash(title, content) });

        if (chunk.length >= IMPORT_CHUNK_SIZE) await flush();
      }

      await flush();
    });

    const created = await noteRepository.findByIdsForUser(userId, ids);
    created.forEach((note) => emitToUser(userId, 'note:created', { note }));

    logger.info(
      { event: 'note.imported', userId, imported: created.length, skipped, failed: errors.length },
      'notes imported',
    );

    return { imported: created.length, skipped, errors };
  },
};

export default noteService;
