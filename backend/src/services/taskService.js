import { logger } from '../config/logger.js';
import noteRepository from '../repositories/noteRepository.js';
import taskRepository from '../repositories/taskRepository.js';
import { emitToUser } from '../sockets/emitter.js';
import { AppError } from '../utils/AppError.js';
import { contentHash } from '../utils/contentHash.js';
import { sanitizeTitle } from '../utils/sanitize.js';
import { TASK_PRIORITIES, TASK_STATUSES } from '../validators/task.js';

function ensureTask(task) {
  if (!task) throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
  return task;
}

function cleanDate(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return value;
}

function cleanPriority(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '' || value === 'none') return null;
  return value;
}

function normalizeSubtasks(subtasks) {
  return (subtasks ?? []).map((item, index) => ({
    ...(item.id ? { id: Number(item.id) } : {}),
    title: String(item.title ?? '').trim(),
    is_completed: Boolean(item.is_completed),
    position: index,
  }));
}

function validateDateRange(startDate, dueDate) {
  if (startDate && dueDate && startDate > dueDate) {
    throw new AppError('Start date cannot be after the due date', 400, 'INVALID_DATE_RANGE');
  }
}

function validateStatus(status) {
  if (status !== undefined && !TASK_STATUSES.includes(status)) {
    throw new AppError('Invalid task status', 400, 'INVALID_STATUS');
  }
}

function validatePriority(priority) {
  if (priority !== undefined && priority !== null && priority !== '' && !TASK_PRIORITIES.includes(priority)) {
    throw new AppError('Invalid task priority', 400, 'INVALID_PRIORITY');
  }
}

async function resolveNote(userId, noteId) {
  const note = await noteRepository.findByIdForUser(noteId, userId);
  if (!note) throw new AppError('Linked note not found', 404, 'TASK_NOTE_NOT_FOUND');
  return note;
}

async function createLinkedNote(userId, title) {
  const cleanTitle = sanitizeTitle(title) || 'Untitled task';
  const cleanContent = '<p></p>';
  const note = await noteRepository.create({
    userId,
    title: cleanTitle,
    content: cleanContent,
    folderId: null,
    contentHash: contentHash(cleanTitle, cleanContent),
  });
  emitToUser(userId, 'note:created', { note });
  return note;
}

async function loadTask(userId, id, options = {}) {
  return taskRepository.findByIdForUser(id, userId, options);
}

export const taskService = {
  async list(userId, query) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(500, Math.max(1, Number(query.limit) || 200));
    const { rows, total } = await taskRepository.listForUser(userId, { ...query, page, limit });
    const pages = Math.max(1, Math.ceil(total / limit));
    return {
      tasks: rows,
      total,
      hasMore: page < pages,
      pagination: { page, limit, total, pages, hasMore: page < pages },
    };
  },

  async summary(userId) {
    const [{ counts, completionRate }, upcomingTasks] = await Promise.all([
      taskRepository.countsForUser(userId),
      taskRepository.upcomingForUser(userId, 5),
    ]);
    return { counts, completionRate, upcomingTasks };
  },

  async get(userId, taskId) {
    return ensureTask(await loadTask(userId, taskId));
  },

  async create(userId, payload) {
    validateStatus(payload.status);
    validatePriority(payload.priority);
    const title = sanitizeTitle(payload.title);
    if (!title) throw new AppError('Task title is required', 400, 'VALIDATION_ERROR');

    const startDate = cleanDate(payload.start_date) ?? null;
    const dueDate = cleanDate(payload.due_date) ?? null;
    validateDateRange(startDate, dueDate);

    let noteId;
    let autoCreatedNote = null;
    if (payload.note_id) {
      const note = await resolveNote(userId, payload.note_id);
      noteId = note.id;
    } else {
      autoCreatedNote = await createLinkedNote(userId, title);
      noteId = autoCreatedNote.id;
    }

    const status = payload.status ?? 'pending';
    const subtasks = normalizeSubtasks(payload.subtasks);
    const taskId = await taskRepository.runInTransaction(async (trx) => {
      const id = await taskRepository.create(
        {
          userId,
          noteId,
          title,
          description: payload.description ?? '',
          status,
          priority: cleanPriority(payload.priority),
          startDate,
          dueDate,
          completedAt: status === 'completed' ? new Date() : null,
        },
        trx,
      );
      await taskRepository.syncSubtasks(id, subtasks, trx);
      return id;
    });

    const task = await loadTask(userId, taskId);
    logger.info({ event: 'task.created', userId, taskId, noteId }, 'task created');
    emitToUser(userId, 'task:created', { task });
    return task;
  },

  async update(userId, taskId, payload) {
    const existing = ensureTask(await loadTask(userId, taskId));
    validateStatus(payload.status);
    validatePriority(payload.priority);

    const patch = {};
    if (payload.title !== undefined) {
      const title = sanitizeTitle(payload.title);
      if (!title) throw new AppError('Task title is required', 400, 'VALIDATION_ERROR');
      patch.title = title;
    }
    if (payload.description !== undefined) patch.description = payload.description ?? '';
    if (payload.status !== undefined) {
      patch.status = payload.status;
      patch.completed_at =
        payload.status === 'completed' ? existing.completed_at ?? new Date() : null;
    }
    if (payload.priority !== undefined) patch.priority = cleanPriority(payload.priority);
    if (payload.note_id !== undefined) {
      const note = await resolveNote(userId, payload.note_id);
      patch.note_id = note.id;
    }
    if (payload.start_date !== undefined) patch.start_date = cleanDate(payload.start_date);
    if (payload.due_date !== undefined) patch.due_date = cleanDate(payload.due_date);

    const nextStart =
      patch.start_date !== undefined ? patch.start_date : existing.start_date ?? null;
    const nextDue = patch.due_date !== undefined ? patch.due_date : existing.due_date ?? null;
    validateDateRange(nextStart, nextDue);

    const hasSubtaskChanges = payload.subtasks !== undefined;
    if (Object.keys(patch).length === 0 && !hasSubtaskChanges) {
      throw new AppError('No fields to update', 400, 'NO_FIELDS');
    }

    await taskRepository.runInTransaction(async (trx) => {
      if (Object.keys(patch).length > 0) {
        await taskRepository.updateForUser(existing.id, userId, patch, trx);
      }
      if (hasSubtaskChanges) {
        await taskRepository.syncSubtasks(
          existing.id,
          normalizeSubtasks(payload.subtasks),
          trx,
        );
      }
    });

    const task = await loadTask(userId, existing.id);
    logger.info({ event: 'task.updated', userId, taskId: existing.id }, 'task updated');
    emitToUser(userId, 'task:updated', { task });
    return task;
  },

  async archive(userId, taskId) {
    const existing = ensureTask(await loadTask(userId, taskId));
    if (!existing.archived_at) await taskRepository.setArchived(existing.id, userId, true);
    const task = await loadTask(userId, existing.id);
    emitToUser(userId, 'task:updated', { task });
    return task;
  },

  async unarchive(userId, taskId) {
    const existing = ensureTask(await loadTask(userId, taskId));
    if (existing.archived_at) await taskRepository.setArchived(existing.id, userId, false);
    const task = await loadTask(userId, existing.id);
    emitToUser(userId, 'task:updated', { task });
    return task;
  },

  async remove(userId, taskId) {
    const existing = ensureTask(await loadTask(userId, taskId));
    await taskRepository.softDelete(existing.id, userId);
    const task = await loadTask(userId, existing.id, { includeDeleted: true });
    logger.info({ event: 'task.trashed', userId, taskId: existing.id }, 'task moved to trash');
    emitToUser(userId, 'task:updated', { task });
    return task;
  },

  async restore(userId, taskId) {
    const existing = ensureTask(await loadTask(userId, taskId, { includeDeleted: true }));
    await taskRepository.restore(existing.id, userId);
    const task = await loadTask(userId, existing.id);
    logger.info({ event: 'task.restored', userId, taskId: existing.id }, 'task restored');
    emitToUser(userId, 'task:updated', { task });
    return task;
  },

  async permanentRemove(userId, taskId) {
    const existing = ensureTask(await loadTask(userId, taskId, { includeDeleted: true }));
    await taskRepository.permanentDelete(existing.id, userId);
    logger.info(
      { event: 'task.deleted', userId, taskId: existing.id },
      'task permanently deleted',
    );
    emitToUser(userId, 'task:deleted', { id: existing.id });
  },

  async duplicate(userId, taskId) {
    const existing = ensureTask(await loadTask(userId, taskId));
    const title = sanitizeTitle(`${existing.title} (copy)`).slice(0, 255);

    const newId = await taskRepository.runInTransaction(async (trx) => {
      const id = await taskRepository.create(
        {
          userId,
          noteId: existing.note_id,
          title,
          description: existing.description ?? '',
          status: 'pending',
          priority: cleanPriority(existing.priority),
          startDate: existing.start_date ?? null,
          dueDate: existing.due_date ?? null,
          completedAt: null,
        },
        trx,
      );
      await taskRepository.syncSubtasks(
        id,
        existing.subtasks.map((item) => ({
          title: item.title,
          is_completed: false,
          position: item.position,
        })),
        trx,
      );
      return id;
    });

    const task = await loadTask(userId, newId);
    logger.info({ event: 'task.duplicated', userId, taskId: existing.id, newId }, 'task duplicated');
    emitToUser(userId, 'task:created', { task });
    return task;
  },

  async bulk(userId, { ids, action, value }) {
    if (!Array.isArray(ids) || ids.length === 0) {
      throw new AppError('Select at least one task', 400, 'VALIDATION_ERROR');
    }
    if (ids.length > 100) {
      throw new AppError('Too many tasks selected', 400, 'VALIDATION_ERROR');
    }

    const includeDeleted = action === 'restore';
    const tasks = await taskRepository.listIdsForUser(userId, ids, { includeDeleted });
    if (tasks.length === 0) return { updated: 0 };

    if (action === 'status') {
      validateStatus(value);
      if (!value) throw new AppError('A status is required', 400, 'VALIDATION_ERROR');
    }
    if (action === 'priority') {
      validatePriority(value);
      if (!TASK_PRIORITIES.includes(value)) {
        throw new AppError('A priority is required', 400, 'VALIDATION_ERROR');
      }
    }

    const now = new Date();
    let updated = 0;

    await taskRepository.runInTransaction(async (trx) => {
      if (action === 'status') {
        for (const task of tasks) {
          const patch = {
            status: value,
            completed_at: value === 'completed' ? task.completed_at ?? now : null,
          };
          updated += await taskRepository.updateForUser(task.id, userId, patch, trx);
        }
      } else if (action === 'priority') {
        const priority = cleanPriority(value);
        updated += await trx('tasks')
          .where({ user_id: userId })
          .whereIn('id', tasks.map((task) => task.id))
          .whereNull('deleted_at')
          .update({ priority });
      } else if (action === 'archive') {
        updated += await trx('tasks')
          .where({ user_id: userId })
          .whereIn('id', tasks.map((task) => task.id))
          .whereNull('deleted_at')
          .update({ archived_at: now });
      } else if (action === 'trash') {
        updated += await trx('tasks')
          .where({ user_id: userId })
          .whereIn('id', tasks.map((task) => task.id))
          .whereNull('deleted_at')
          .update({ deleted_at: now });
      } else if (action === 'restore') {
        updated += await trx('tasks')
          .where({ user_id: userId })
          .whereIn('id', tasks.map((task) => task.id))
          .whereNotNull('deleted_at')
          .update({ deleted_at: null });
      }
    });

    logger.info({ event: 'task.bulk', userId, action, count: updated }, 'tasks bulk updated');
    emitToUser(userId, 'task:bulk_updated', { action });
    return { updated };
  },
};

export default taskService;
