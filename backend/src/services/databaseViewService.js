import { logger } from '../config/logger.js';
import databaseViewRepository, { MAX_VIEWS } from '../repositories/databaseViewRepository.js';
import { AppError } from '../utils/AppError.js';

function cleanName(value) {
  const name = String(value ?? '').trim();
  if (!name) throw new AppError('View name is required', 400, 'VALIDATION_ERROR');
  if (name.length > 100) throw new AppError('View name must be at most 100 characters', 400, 'VALIDATION_ERROR');
  return name;
}

function isDuplicate(error) {
  return error?.code === 'ER_DUP_ENTRY' || error?.errno === 1062;
}

function cleanFilters(filters) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return { sort: 'updated' };
  return {
    search: String(filters.search ?? '').trim().slice(0, 120),
    note_type: filters.note_type || null,
    tag_id: filters.tag_id ? Number(filters.tag_id) : null,
    folder_id: filters.folder_id ? Number(filters.folder_id) : null,
    sort: ['updated', 'created', 'title'].includes(filters.sort) ? filters.sort : 'updated',
  };
}

async function ensureView(userId, id) {
  const view = await databaseViewRepository.findByIdForUser(id, userId);
  if (!view) throw new AppError('Database view not found', 404, 'DATABASE_VIEW_NOT_FOUND');
  return view;
}

export const databaseViewService = {
  async list(userId) {
    return { views: await databaseViewRepository.listForUser(userId) };
  },

  async create(userId, payload) {
    if ((await databaseViewRepository.countForUser(userId)) >= MAX_VIEWS) {
      throw new AppError(`You can keep up to ${MAX_VIEWS} database views`, 400, 'DATABASE_VIEW_LIMIT');
    }
    const name = cleanName(payload.name);
    if (await databaseViewRepository.findByName(userId, name)) {
      throw new AppError('A view with that name already exists', 409, 'DATABASE_VIEW_EXISTS');
    }
    try {
      const view = await databaseViewRepository.create({
        userId,
        name,
        viewType: payload.view_type,
        filters: cleanFilters(payload.filters),
      });
      logger.info({ event: 'database_view.created', userId, viewId: view.id }, 'database view created');
      return { view };
    } catch (error) {
      if (isDuplicate(error)) throw new AppError('A view with that name already exists', 409, 'DATABASE_VIEW_EXISTS');
      throw error;
    }
  },

  async update(userId, id, payload) {
    const existing = await ensureView(userId, id);
    const patch = {};
    if (payload.name !== undefined) {
      const name = cleanName(payload.name);
      const duplicate = await databaseViewRepository.findByName(userId, name);
      if (duplicate && duplicate.id !== existing.id) throw new AppError('A view with that name already exists', 409, 'DATABASE_VIEW_EXISTS');
      patch.name = name;
    }
    if (payload.view_type !== undefined) patch.viewType = payload.view_type;
    if (payload.filters !== undefined) patch.filters = cleanFilters(payload.filters);
    try {
      return { view: await databaseViewRepository.update(id, userId, patch) };
    } catch (error) {
      if (isDuplicate(error)) throw new AppError('A view with that name already exists', 409, 'DATABASE_VIEW_EXISTS');
      throw error;
    }
  },

  async remove(userId, id) {
    await ensureView(userId, id);
    await databaseViewRepository.remove(id, userId);
    return { id };
  },

  async rows(userId, id) {
    const view = await ensureView(userId, id);
    const rows = await databaseViewRepository.rowsForUser(userId, view.filters ?? {});
    return { view, rows };
  },
};

export default databaseViewService;
