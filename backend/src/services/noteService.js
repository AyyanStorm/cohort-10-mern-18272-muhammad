import bcrypt from 'bcrypt';

import { logger } from '../config/logger.js';
import aiRepository, { toAiSuggestions } from '../repositories/aiRepository.js';
import attachmentRepository from '../repositories/attachmentRepository.js';
import attachmentService from './attachmentService.js';
import categoryRepository from '../repositories/categoryRepository.js';
import noteRepository from '../repositories/noteRepository.js';
import { resolveResourceAccess } from './shareAccessService.js';
import tagRepository from '../repositories/tagRepository.js';
import taskRepository from '../repositories/taskRepository.js';
import versionRepository from '../repositories/versionRepository.js';
import { db } from '../config/db.js';
import { enqueueForNote } from './aiSuggestions.js';
import { emitToUser } from '../sockets/emitter.js';
import { AppError } from '../utils/AppError.js';
import { contentHash } from '../utils/contentHash.js';
import { buildDocxBuffer } from '../utils/docx.js';
import { sanitizeNoteContent, sanitizeTitle } from '../utils/sanitize.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';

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
  const workspaceId = currentWorkspaceId();
  if (
    workspaceId &&
    note.workspace_id !== undefined &&
    note.workspace_id !== null &&
    Number(note.workspace_id) !== Number(workspaceId)
  ) {
    throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  }
  return note;
}

// A locked note keeps its title/metadata but withholds the body until the owner
// enters the lock password. This is a UI/API gate, not end-to-end encryption.
function withLockView(note) {
  if (!note || !note.locked) return note;
  return { ...note, content: '', locked: true };
}

export const noteService = {
  async list(userId, query) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));

    const { rows, total, fuzzy = false } = await noteRepository.listForUser(userId, {
      ...query,
      page,
      limit,
    });

    const pages = Math.max(1, Math.ceil(total / limit));
    const hasMore = page < pages;

    return {
      notes: rows.map(withLockView),
      // `total` and `hasMore` are also mirrored at the top level so a client can
      // page without reading the pagination block. Every existing field keeps
      // its old name and meaning.
      total,
      hasMore,
      ...(fuzzy ? { fuzzy: true } : {}),
      pagination: { page, limit, total, pages, hasMore },
    };
  },

  async get(userId, noteId) {
    const raw = await noteRepository.findById(noteId);
    let sharedRole = null;
    if (!raw) ensureOwnership(raw, userId);
    if (Number(raw.user_id) !== Number(userId)) {
      const access = await resolveResourceAccess(userId, 'note', noteId);
      if (!access) ensureOwnership(raw, userId);
      sharedRole = access.role;
    } else {
      ensureOwnership(raw, userId);
    }
    const note = raw;
    const aiRow = await aiRepository.findSuggestions(note.id);
    const tags = note.tags ?? (await tagRepository.tagsForNote(note.id));
    try {
      await noteRepository.recordView(userId, note.id);
    } catch (error) {
      logger.error({ event: 'note.view_failed', userId, noteId: note.id, err: error }, 'could not record note view');
    }

    if (note.locked) {
      return {
        ...note,
        content: '',
        tags,
        aiSuggestions: { title: '', tags: [], folder: '', status: 'disabled' },
      };
    }

    return {
      ...note,
      ...(sharedRole ? { sharedRole } : {}),
      tags,
      aiSuggestions: aiRow ? toAiSuggestions(aiRow) : { title: '', tags: [], folder: '', status: 'disabled' },
    };
  },

  async create(userId, { title, content, folder, category, color = null, pinned = false, favorite = false }) {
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
      color,
      pinned: Boolean(pinned),
      favorite: Boolean(favorite),
    });

    logger.info({ event: 'note.created', userId, noteId: note.id }, 'note created');
    emitToUser(userId, 'note:created', { note });
    await queueSuggestions(note.id, userId);
    try {
      const { default: knowledgeService } = await import('./knowledgeService.js');
      await knowledgeService.syncNoteLinks(userId, note.id);
    } catch {
      // Link detection is best-effort and must never fail a note save.
    }
    return note;
  },

  async update(userId, noteId, payload) {
    const raw = await noteRepository.findById(noteId);
    const exists = Boolean(raw);
    if (exists && payload.expectedUpdatedAt) {
      const expected = new Date(payload.expectedUpdatedAt).getTime();
      const current = new Date(raw.updated_at).getTime();
      if (Number.isFinite(expected) && expected !== current) {
        throw new AppError(
          'This note changed on another device',
          409,
          'NOTE_CONFLICT',
          true,
          {
            current: {
              id: raw.id,
              title: raw.title,
              content: raw.content,
              updated_at: raw.updated_at,
            },
          },
        );
      }
    }
    if (exists && Number(raw.user_id) !== Number(userId)) {
      const access = await resolveResourceAccess(userId, 'note', noteId);
      if (!access) ensureOwnership(raw, userId);
      if (access.role === 'viewer') {
        throw new AppError('You only have view access to this shared note', 403, 'SHARE_VIEW_ONLY');
      }
      if (raw.locked) {
        throw new AppError('This note is locked. Unlock it before editing.', 423, 'NOTE_LOCKED');
      }
      const forbidden = Object.keys(payload).filter((key) => !['title', 'content'].includes(key));
      if (forbidden.length > 0) {
        throw new AppError('Shared editors can only change the title and content', 403, 'SHARE_EDIT_FIELDS');
      }
      const patch = {};
      if (payload.title !== undefined) patch.title = sanitizeTitle(payload.title);
      if (payload.content !== undefined) patch.content = sanitizeNoteContent(payload.content);
      if (Object.keys(patch).length === 0) throw new AppError('No fields to update', 400, 'NO_FIELDS');
      const ownerId = raw.user_id;
      if (payload.title !== undefined || payload.content !== undefined) {
        const nextTitle = patch.title !== undefined ? patch.title : raw.title;
        const nextContent = patch.content !== undefined ? patch.content : raw.content;
        patch.content_hash = contentHash(nextTitle, nextContent);
      }
      const updated = await noteRepository.updateForOwner(raw.id, ownerId, patch);
      emitToUser(ownerId, 'note:updated', { note: updated });
      logger.info({ event: 'note.shared_updated', userId, ownerId, noteId: updated.id }, 'shared note updated');
      return { ...updated, sharedRole: access.role };
    }
    const existing = ensureOwnership(raw, userId);
    if (existing.locked) {
      throw new AppError('This note is locked. Unlock it before editing.', 423, 'NOTE_LOCKED');
    }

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
    if (payload.color !== undefined) patch.color = payload.color;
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

    // Keep the previous version before a real text/meta change overwrites it.
    const meaningfulChange =
      metaChanged &&
      ((patch.title !== undefined && patch.title !== existing.title) ||
        (patch.content !== undefined && patch.content !== existing.content) ||
        (patch.folder_id !== undefined && patch.folder_id !== existing.folder_id));
    if (meaningfulChange) {
      try {
        let previousFolder = '';
        if (existing.folder_id) {
          const folderRow = await db('folders')
            .where({ id: existing.folder_id, user_id: userId })
            .select('name')
            .first();
          previousFolder = folderRow?.name || '';
        }
        await versionRepository.createForNote({
          noteId: existing.id,
          userId,
          title: existing.title || '',
          content: existing.content || '',
          folder: previousFolder,
        });
      } catch (error) {
        // History is best-effort: a snapshot failure must never block a save.
        logger.error(
          { event: 'note.version_snapshot_failed', noteId: existing.id, userId, err: error },
          'could not snapshot note version',
        );
      }
    }

    const note = await noteRepository.updateForUser(existing.id, userId, patch);
    try {
      const { default: knowledgeService } = await import('./knowledgeService.js');
      await knowledgeService.syncNoteLinks(userId, existing.id);
    } catch {
      // Link detection is best-effort and must never fail a note save.
    }
    logger.info({ event: 'note.updated', userId, noteId: existing.id }, 'note updated');
    emitToUser(userId, 'note:updated', { note });
    if (textChanged) await queueSuggestions(note.id, userId);
    return note;
  },

  async lock(userId, noteId, password) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);
    const hash = await bcrypt.hash(password, 10);
    const updated = await noteRepository.updateForUser(existing.id, userId, {
      lock_password_hash: hash,
      updated_at: existing.updated_at,
    });
    logger.info({ event: 'note.locked', userId, noteId: existing.id }, 'note locked');
    const view = withLockView(updated);
    emitToUser(userId, 'note:updated', { note: view });
    return view;
  },

  async unlock(userId, noteId, password) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);
    if (!existing.locked) {
      throw new AppError('This note is not locked', 400, 'NOTE_NOT_LOCKED');
    }
    const hash = await noteRepository.lockHashForUser(existing.id, userId);
    const valid = hash ? await bcrypt.compare(password, hash) : false;
    if (!valid) {
      throw new AppError('Incorrect note password', 401, 'INVALID_LOCK_PASSWORD');
    }
    await noteRepository.updateForUser(existing.id, userId, {
      lock_password_hash: null,
      updated_at: existing.updated_at,
    });
    const note = await this.get(userId, existing.id);
    logger.info({ event: 'note.unlocked', userId, noteId: existing.id }, 'note unlocked');
    emitToUser(userId, 'note:updated', { note });
    return note;
  },

  async exportDocx(userId, noteId) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);
    if (existing.locked) {
      throw new AppError('Unlock this note before exporting it.', 423, 'NOTE_LOCKED');
    }
    const buffer = buildDocxBuffer({ title: existing.title || 'Untitled note', html: existing.content || '' });
    return { buffer, title: existing.title || 'Untitled note' };
  },

  async listVersions(userId, noteId) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);
    const versions = await versionRepository.listForNote(existing.id, userId);
    return { versions };
  },

  async restoreVersion(userId, noteId, versionId) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);
    const version = await versionRepository.findByIdForNote(versionId, existing.id, userId);
    if (!version) throw new AppError('Version not found', 404, 'VERSION_NOT_FOUND');
    const note = await this.update(userId, existing.id, {
      title: version.title,
      content: version.content,
      folder: version.folder,
    });
    logger.info(
      { event: 'note.version_restored', userId, noteId: existing.id, versionId: version.id },
      'note version restored',
    );
    return note;
  },

  async duplicate(userId, noteId) {
    const existing = ensureOwnership(await noteRepository.findById(noteId), userId);
    let folderName = '';
    if (existing.folder_id) {
      const folderRow = await db('folders')
        .where({ id: existing.folder_id, user_id: userId })
        .select('name')
        .first();
      folderName = folderRow?.name || '';
    }
    const baseTitle = (existing.title || 'Untitled note').slice(0, 248);
    const copy = await this.create(userId, {
      title: `${baseTitle} (copy)`,
      content: existing.content || '',
      folder: folderName,
    });
    logger.info(
      { event: 'note.duplicated', userId, noteId: existing.id, copyId: copy.id },
      'note duplicated',
    );
    return copy;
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

    // A note referenced by any linked task (active, archived or trashed) cannot
    // be permanently deleted until those tasks are removed or relinked. The
    // notes trash UI explains this before calling.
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

  async bulk(userId, { ids, action, folderId }) {
    const includeDeleted = action === 'restore';
    const notes = await noteRepository.findByIdsForUser(userId, ids, { includeDeleted });
    const ownedIds = notes.map((note) => note.id);
    if (ownedIds.length === 0) return { updated: 0, ids: [] };

    let targetFolderId = null;
    if (action === 'move' && folderId !== null && folderId !== undefined) {
      const folder = await categoryRepository.findByIdForUser(userId, folderId);
      if (!folder) {
        throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
      }
      targetFolderId = folder.id;
    }

    const now = new Date();
    let updated = 0;

    await db.transaction(async (trx) => {
      const scoped = () =>
        trx('notes').where('user_id', userId).whereIn('id', ownedIds);

      if (action === 'move') {
        updated = await scoped()
          .whereNull('deleted_at')
          .update({ folder_id: targetFolderId });
      } else if (action === 'archive') {
        updated = await scoped()
          .whereNull('deleted_at')
          .whereNull('archived_at')
          .update({ archived_at: now, updated_at: trx.raw('updated_at') });
      } else if (action === 'unarchive') {
        updated = await scoped()
          .whereNull('deleted_at')
          .whereNotNull('archived_at')
          .update({ archived_at: null, updated_at: trx.raw('updated_at') });
      } else if (action === 'trash') {
        updated = await scoped()
          .whereNull('deleted_at')
          .update({ deleted_at: now, updated_at: trx.raw('updated_at') });
      } else if (action === 'restore') {
        updated = await scoped()
          .whereNotNull('deleted_at')
          .update({ deleted_at: null, updated_at: trx.raw('updated_at') });
      }
    });

    logger.info(
      { event: 'note.bulk', userId, action, count: updated },
      'notes bulk updated',
    );
    if (updated > 0) emitToUser(userId, 'note:bulk_updated', { action, ids: ownedIds });
    return { updated, ids: ownedIds };
  },

  async counts(userId) {
    return { counts: await noteRepository.countsForUser(userId) };
  },

  async reorder(userId, ids) {
    const notes = await noteRepository.findByIdsForUser(userId, ids);
    if (notes.length !== ids.length) {
      throw new AppError('Some notes were not found', 404, 'NOTE_NOT_FOUND');
    }
    await noteRepository.reorderForUser(userId, ids);
    logger.info({ event: 'note.reordered', userId, count: ids.length }, 'notes reordered');
    emitToUser(userId, 'note:bulk_updated', { action: 'reorder', ids });
    return { ids };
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
