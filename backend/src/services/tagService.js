import { logger } from '../config/logger.js';
import noteRepository from '../repositories/noteRepository.js';
import tagRepository from '../repositories/tagRepository.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeTagName } from '../utils/sanitize.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';

const DUPLICATE_ENTRY = 'ER_DUP_ENTRY';

// Mirror folders: tags can be nested up to five levels (0..4).
export const MAX_TAG_DEPTH = 4;

function assertTagPlacement(rows, { parentId, selfId = null }) {
  if (parentId === null) return;
  const byId = new Map(rows.map((row) => [row.id, row]));
  const parent = byId.get(parentId);
  if (!parent) {
    throw new AppError('Parent tag not found', 404, 'TAG_NOT_FOUND');
  }
  let parentDepth = 0;
  let current = parent;
  const seen = new Set();
  while (current) {
    if (seen.has(current.id)) {
      throw new AppError('Tag hierarchy contains a cycle', 400, 'TAG_CYCLE');
    }
    seen.add(current.id);
    if (selfId !== null && current.id === selfId) {
      throw new AppError('A tag cannot be moved inside itself or one of its subtags', 400, 'TAG_CYCLE');
    }
    if (current.parentId) {
      parentDepth += 1;
      current = byId.get(current.parentId) ?? null;
    } else {
      current = null;
    }
  }
  let subtreeHeight = 0;
  if (selfId !== null) {
    const childrenByParent = new Map();
    for (const row of rows) {
      if (!row.parentId) continue;
      const list = childrenByParent.get(row.parentId) ?? [];
      list.push(row.id);
      childrenByParent.set(row.parentId, list);
    }
    const heightOf = (id, guard) => {
      if (guard.has(id)) return 0;
      const nextGuard = new Set(guard);
      nextGuard.add(id);
      let height = 0;
      for (const childId of childrenByParent.get(id) ?? []) {
        height = Math.max(height, 1 + heightOf(childId, nextGuard));
      }
      return height;
    };
    subtreeHeight = heightOf(selfId, new Set());
  }
  if (parentDepth + 1 + subtreeHeight > MAX_TAG_DEPTH) {
    throw new AppError(`Tags can be nested up to ${MAX_TAG_DEPTH + 1} levels deep`, 400, 'TAG_DEPTH');
  }
}

function cleanName(raw) {
  const name = sanitizeTagName(raw);
  if (!name) {
    throw new AppError('Tag name is required', 400, 'VALIDATION_ERROR');
  }
  if (name.length > 50) {
    throw new AppError('Tag name must be at most 50 characters', 400, 'VALIDATION_ERROR');
  }
  return name;
}

function isDuplicate(error) {
  return error?.code === DUPLICATE_ENTRY || error?.errno === 1062;
}

async function ownedNote(userId, noteId) {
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
  return note;
}

export const tagService = {
  async list(userId) {
    return { tags: await tagRepository.listForUser(userId) };
  },

  async create(userId, { name, color = null, parentId = null }) {
    const clean = cleanName(name);
    const nextParentId = parentId ?? null;

    const existing = await tagRepository.findByNameForUser(userId, clean);
    if (existing) {
      throw new AppError('You already have a tag with that name', 409, 'TAG_EXISTS');
    }
    if (nextParentId !== null) {
      const rows = await tagRepository.listForUser(userId);
      assertTagPlacement(rows, { parentId: nextParentId });
    }

    try {
      const tag = await tagRepository.create(userId, clean, color, nextParentId);
      logger.info({ event: 'tag.created', userId, tagId: tag.id, parentId: nextParentId }, 'tag created');
      return { tag };
    } catch (error) {
      if (isDuplicate(error)) {
        throw new AppError('You already have a tag with that name', 409, 'TAG_EXISTS');
      }
      throw error;
    }
  },

  async rename(userId, tagId, payload) {
    const tag = await tagRepository.findByIdForUser(userId, tagId);
    if (!tag) {
      throw new AppError('Tag not found', 404, 'TAG_NOT_FOUND');
    }

    const nextName = payload.name !== undefined ? cleanName(payload.name) : tag.name;
    const nextColor = payload.color !== undefined ? payload.color : tag.color ?? null;
    const nextParentId = payload.parentId !== undefined ? payload.parentId : tag.parentId ?? null;
    const changingName = nextName !== tag.name;
    const changingColor = nextColor !== (tag.color ?? null);
    const changingParent = nextParentId !== (tag.parentId ?? null);

    if (changingName) {
      const clash = await tagRepository.findByNameForUser(userId, nextName);
      if (clash && clash.id !== tag.id) {
        throw new AppError('You already have a tag with that name', 409, 'TAG_EXISTS');
      }
    }
    if (changingParent) {
      const rows = await tagRepository.listForUser(userId);
      assertTagPlacement(rows, { parentId: nextParentId, selfId: tag.id });
    }

    if (!changingName && !changingColor && !changingParent) {
      return { tag };
    }

    const patch = {};
    if (changingName) patch.name = nextName;
    if (changingColor) patch.color = nextColor;
    if (changingParent) patch.parentId = nextParentId;

    try {
      await tagRepository.update(userId, tagId, patch);
    } catch (error) {
      if (isDuplicate(error)) {
        throw new AppError('You already have a tag with that name', 409, 'TAG_EXISTS');
      }
      throw error;
    }

    logger.info(
      { event: 'tag.updated', userId, tagId, parentId: nextParentId },
      changingParent ? 'tag moved' : changingColor ? 'tag customized' : 'tag renamed',
    );
    const updated = { id: tag.id, name: nextName, noteCount: tag.noteCount };
    if (nextColor) updated.color = nextColor;
    if (nextParentId != null) updated.parentId = nextParentId;
    return { tag: updated };
  },

  async remove(userId, tagId) {
    const tag = await tagRepository.findByIdForUser(userId, tagId);
    if (!tag) {
      throw new AppError('Tag not found', 404, 'TAG_NOT_FOUND');
    }

    await tagRepository.remove(userId, tagId);
    logger.info({ event: 'tag.deleted', userId, tagId }, 'tag deleted');
    return { id: tag.id };
  },

  /**
   * Attaches a tag to a note. Accepts an existing tagId or a name; a name that
   * does not exist yet is created for this user, which is what the editor's
   * autocomplete input does when the user types a new tag.
   */
  async attachToNote(userId, noteId, { tagId, name }) {
    const note = await ownedNote(userId, noteId);

    let tag;
    if (tagId) {
      tag = await tagRepository.findByIdForUser(userId, tagId);
      if (!tag) {
        throw new AppError('Tag not found', 404, 'TAG_NOT_FOUND');
      }
    } else {
      const clean = cleanName(name);
      tag = await tagRepository.findByNameForUser(userId, clean);
      if (!tag) {
        try {
          tag = await tagRepository.create(userId, clean);
        } catch (error) {
          // Lost a race creating the same name; use the winner.
          if (!isDuplicate(error)) throw error;
          tag = await tagRepository.findByNameForUser(userId, clean);
        }
      }
    }

    await tagRepository.attach(note.id, tag.id);
    logger.info({ event: 'tag.attached', userId, noteId: note.id, tagId: tag.id }, 'tag attached');
    return { tags: await tagRepository.tagsForNote(note.id) };
  },

  async detachFromNote(userId, noteId, tagId) {
    const note = await ownedNote(userId, noteId);

    // A tag id that is not this user's cannot be detached from their note.
    const tag = await tagRepository.findByIdForUser(userId, tagId);
    if (!tag) {
      throw new AppError('Tag not found', 404, 'TAG_NOT_FOUND');
    }

    await tagRepository.detach(note.id, tagId);
    logger.info({ event: 'tag.detached', userId, noteId: note.id, tagId }, 'tag detached');
    return { tags: await tagRepository.tagsForNote(note.id) };
  },
};

export default tagService;
