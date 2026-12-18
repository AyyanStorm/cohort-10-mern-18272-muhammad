import { logger } from '../config/logger.js';
import categoryRepository from '../repositories/categoryRepository.js';
import { AppError } from '../utils/AppError.js';
import { sanitizeTitle } from '../utils/sanitize.js';

const DUPLICATE_ENTRY = 'ER_DUP_ENTRY';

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

export const categoryService = {
  async list(userId) {
    return { categories: await categoryRepository.listForUser(userId) };
  },

  async create(userId, { name }) {
    const clean = cleanName(name);
    const existing = await categoryRepository.findByNameForUser(userId, clean);
    if (existing) {
      throw new AppError('You already have a category with that name', 409, 'CATEGORY_EXISTS');
    }

    try {
      const category = await categoryRepository.create(userId, clean);
      logger.info({ event: 'category.created', userId, categoryId: category.id }, 'category created');
      return { category };
    } catch (error) {
      if (isDuplicate(error)) {
        throw new AppError('You already have a category with that name', 409, 'CATEGORY_EXISTS');
      }
      throw error;
    }
  },

  async rename(userId, categoryId, { name }) {
    const clean = cleanName(name);
    const category = await categoryRepository.findByIdForUser(userId, categoryId);
    if (!category) {
      throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
    }

    const clash = await categoryRepository.findByNameForUser(userId, clean);
    if (clash && clash.id !== category.id) {
      throw new AppError('You already have a category with that name', 409, 'CATEGORY_EXISTS');
    }

    try {
      await categoryRepository.rename(userId, categoryId, clean);
    } catch (error) {
      if (isDuplicate(error)) {
        throw new AppError('You already have a category with that name', 409, 'CATEGORY_EXISTS');
      }
      throw error;
    }

    logger.info({ event: 'category.renamed', userId, categoryId }, 'category renamed');
    return { category: { ...category, name: clean } };
  },

  async remove(userId, categoryId) {
    const category = await categoryRepository.findByIdForUser(userId, categoryId);
    if (!category) {
      throw new AppError('Category not found', 404, 'CATEGORY_NOT_FOUND');
    }

    // notes.folder_id is ON DELETE SET NULL, so the notes stay intact as
    // uncategorised rather than being removed with the category.
    await categoryRepository.remove(userId, categoryId);
    logger.info({ event: 'category.deleted', userId, categoryId }, 'category deleted');
    return { id: category.id };
  },
};

export default categoryService;
