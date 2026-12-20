import { logger } from '../config/logger.js';
import categoryRepository from '../repositories/categoryRepository.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeTitle } from '../utils/sanitize.js';

const DUPLICATE_ENTRY = 'ER_DUP_ENTRY';

// Root folders are level 0; five levels (0..4) keeps breadcrumbs and the
// sidebar readable while still allowing a realistic hierarchy.
export const MAX_FOLDER_DEPTH = 4;

function cleanName(raw) {
  const name = sanitizeTitle(raw);
  if (!name) {
    throw new AppError('Category name is required', 400, 'VALIDATION_ERROR');
  }
  if (name.length > 100) {
    throw new AppError('Category name must be at most 100 characters', 400, 'VALIDATION_ERROR');
  }
  return name;
}

function isDuplicate(error) {
  return error?.code === DUPLICATE_ENTRY || error?.errno === 1062;
}

/**
 * Validate that `parentId` belongs to the user, does not create a cycle and
 * keeps the whole subtree within MAX_FOLDER_DEPTH.
 */
function assertPlacement(rows, { parentId, selfId = null }) {
  if (parentId === null) return;

  const byId = new Map(rows.map((row) => [row.id, row]));
  const parent = byId.get(parentId);
  if (!parent) {
    throw new AppError('Parent category not found', 404, 'CATEGORY_NOT_FOUND');
  }

  let parentDepth = 0;
  let current = parent;
  const seen = new Set();
  while (current) {
    if (seen.has(current.id)) {
      throw new AppError('Category hierarchy contains a cycle', 400, 'CATEGORY_CYCLE');
    }
    seen.add(current.id);
    if (selfId !== null && current.id === selfId) {
      throw new AppError(
        'A category cannot be moved inside itself or one of its subcategories',
        400,
        'CATEGORY_CYCLE',
      );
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

  if (parentDepth + 1 + subtreeHeight > MAX_FOLDER_DEPTH) {
    throw new AppError(
      `Categories can be nested up to ${MAX_FOLDER_DEPTH + 1} levels deep`,
      400,
      'CATEGORY_DEPTH',
    );
  }
}

export const categoryService = {
  async list(userId) {
    return { categories: await categoryRepository.listForUser(userId) };
  },

  async create(
    userId,
    { name, parentId = null, color = null, icon = null, cover = null, pinned = false, favorite = false },
  ) {
    const clean = cleanName(name);
    const nextParentId = parentId ?? null;
    const existing = await categoryRepository.findByNameForUser(userId, clean);
    if (existing) {
      throw new AppError('You already have a category with that name', 409, 'CATEGORY_EXISTS');
    }

    const rows = await categoryRepository.listForUser(userId);
    assertPlacement(rows, { parentId: nextParentId });

    try {
      const category = await categoryRepository.create(userId, clean, nextParentId, {
        color,
        icon,
        cover,
        pinned,
        favorite,
      });
      logger.info(
        { event: 'category.created', userId, categoryId: category.id, parentId: nextParentId },
        'category created',
      );
      return { category };
    } catch (error) {
      if (isDuplicate(error)) {
        throw new AppError('You already have a category with that name', 409, 'CATEGORY_EXISTS');
      }
      throw error;
    }
  },

  async rename(userId, categoryId, payload) {
    const category = await categoryRepository.findByIdForUser(userId, categoryId);
    if (!category) {
      throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
    }

    const nextName = payload.name !== undefined ? cleanName(payload.name) : category.name;
    const nextParentId =
      payload.parentId !== undefined ? payload.parentId : category.parentId ?? null;
    const nextColor = payload.color !== undefined ? payload.color : category.color ?? null;
    const nextIcon = payload.icon !== undefined ? payload.icon : category.icon ?? null;
    const nextCover = payload.cover !== undefined ? payload.cover : category.cover ?? null;
    const nextPinned =
      payload.pinned !== undefined ? Boolean(payload.pinned) : Boolean(category.pinned);
    const nextFavorite =
      payload.favorite !== undefined ? Boolean(payload.favorite) : Boolean(category.favorite);
    const changingParent = nextParentId !== (category.parentId ?? null);
    const changingName = nextName !== category.name;
    const changingAppearance =
      nextColor !== (category.color ?? null) ||
      nextIcon !== (category.icon ?? null) ||
      nextCover !== (category.cover ?? null) ||
      nextPinned !== Boolean(category.pinned) ||
      nextFavorite !== Boolean(category.favorite);

    if (changingName) {
      const clash = await categoryRepository.findByNameForUser(userId, nextName);
      if (clash && clash.id !== category.id) {
        throw new AppError('You already have a category with that name', 409, 'CATEGORY_EXISTS');
      }
    }

    if (changingParent) {
      const rows = await categoryRepository.listForUser(userId);
      assertPlacement(rows, { parentId: nextParentId, selfId: category.id });
    }

    const patch = {};
    if (changingName) patch.name = nextName;
    if (changingParent) patch.parentId = nextParentId;
    if (nextColor !== (category.color ?? null)) patch.color = nextColor;
    if (nextIcon !== (category.icon ?? null)) patch.icon = nextIcon;
    if (nextCover !== (category.cover ?? null)) patch.cover = nextCover;
    if (nextPinned !== Boolean(category.pinned)) patch.pinned = nextPinned;
    if (nextFavorite !== Boolean(category.favorite)) patch.favorite = nextFavorite;
    if (Object.keys(patch).length === 0) {
      return { category };
    }

    try {
      await categoryRepository.update(userId, categoryId, patch);
    } catch (error) {
      if (isDuplicate(error)) {
        throw new AppError('You already have a category with that name', 409, 'CATEGORY_EXISTS');
      }
      throw error;
    }

    logger.info(
      { event: 'category.updated', userId, categoryId },
      changingParent
        ? 'category moved'
        : changingAppearance
          ? 'category customized'
          : 'category renamed',
    );
    return {
      category: {
        ...category,
        name: nextName,
        parentId: nextParentId,
        color: nextColor,
        icon: nextIcon,
        cover: nextCover,
        pinned: nextPinned,
        favorite: nextFavorite,
      },
    };
  },

  async remove(userId, categoryId) {
    const category = await categoryRepository.findByIdForUser(userId, categoryId);
    if (!category) {
      throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
    }

    // notes.folder_id and folders.parent_id are ON DELETE SET NULL, so notes
    // become uncategorised and subfolders are promoted to the top level.
    await categoryRepository.remove(userId, categoryId);
    logger.info({ event: 'category.deleted', userId, categoryId }, 'category deleted');
    return { id: category.id };
  },
};

export default categoryService;
