import { logger } from '../config/logger.js';
import noteRepository from '../repositories/noteRepository.js';
import projectRepository from '../repositories/projectRepository.js';
import taskRepository from '../repositories/taskRepository.js';
import { emitToUser } from '../sockets/emitter.js';
import { AppError } from '../utils/AppError.js';
import { contentHash } from '../utils/contentHash.js';
import { sanitizeTitle } from '../utils/sanitize.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { TASK_PRIORITIES, TASK_RECURRENCE_RULES, TASK_STATUSES } from '../validators/task.js';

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
    parent_id: item.parent_id ?? null,
  }));
}

function normalizeTaskTagNames(tags) {
  const seen = new Set();
  const names = [];
  for (const raw of tags ?? []) {
    const name = String(raw ?? '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

function subtaskProgress(subtasks) {
  if (!subtasks?.length) return null;
  const done = subtasks.filter((item) => item.is_completed).length;
  return Math.round((done / subtasks.length) * 100);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function taskToNoteHtml(task) {
  const parts = [];
  const description = String(task.description ?? '').trim();
  if (description) {
    const paragraphs = description
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => `<p>${escapeHtml(line)}</p>`)
      .join('');
    parts.push(paragraphs || `<p>${escapeHtml(description)}</p>`);
  }
  const subtasks = task.subtasks ?? [];
  if (subtasks.length > 0) {
    const items = subtasks
      .map((item) => {
        const checked = item.is_completed ? 'true' : 'false';
        const checkedAttr = item.is_completed ? ' checked' : '';
        return `<li data-type="taskItem" data-checked="${checked}"><label><input type="checkbox"${checkedAttr}><span></span></label><div><p>${escapeHtml(item.title)}</p></div></li>`;
      })
      .join('');
    parts.push(`<ul data-type="taskList">${items}</ul>`);
  }
  if (parts.length === 0) parts.push('<p></p>');
  return parts.join('');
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

async function resolveTaskCategory(userId, payload, trx = null) {
  if (payload.category_id !== undefined) {
    if (payload.category_id === null) return null;
    const category = await taskRepository.findCategoryByIdForUser(payload.category_id, userId);
    if (!category) {
      throw new AppError('Task category not found', 404, 'TASK_CATEGORY_NOT_FOUND');
    }
    return category.id;
  }
  if (payload.task_category !== undefined) {
    const name = String(payload.task_category ?? '').trim().slice(0, 80);
    if (!name) return null;
    let category = await taskRepository.findCategoryByNameForUser(userId, name, trx ?? undefined);
    if (!category) {
      category = await taskRepository.createCategoryForUser(userId, name, trx ?? undefined);
    }
    return category.id;
  }
  return undefined;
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


function normalizeRecurrence(value) {
  if (value === undefined) return undefined;
  if (value === null || value === '' || value === 'none') return null;
  if (!TASK_RECURRENCE_RULES.includes(value)) {
    throw new AppError('Unsupported recurrence rule', 400, 'VALIDATION_ERROR');
  }
  return value;
}

function addRecurrence(dateKey, rule) {
  const [year, month, day] = dateKey.split('-').map(Number);
  if (rule === 'daily') return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
  if (rule === 'weekly') return new Date(Date.UTC(year, month - 1, day + 7)).toISOString().slice(0, 10);
  if (rule === 'monthly') {
    const nextMonth = new Date(Date.UTC(year, month, 1));
    const lastDay = new Date(Date.UTC(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth() + 1, 0)).getUTCDate();
    const clampedDay = Math.min(day, lastDay);
    return new Date(Date.UTC(nextMonth.getUTCFullYear(), nextMonth.getUTCMonth(), clampedDay))
      .toISOString().slice(0, 10);
  }
  return null;
}

async function resolveBlocker(userId, blockerId, selfId = null) {
  if (blockerId === undefined || blockerId === null) return null;
  const id = Number(blockerId);
  if (!Number.isInteger(id) || id <= 0) throw new AppError('Invalid blocking task', 400, 'VALIDATION_ERROR');
  if (selfId && id === selfId) throw new AppError('A task cannot block itself', 400, 'TASK_DEPENDENCY_CYCLE');
  const blocker = await taskRepository.findByIdForUser(id, userId);
  if (!blocker) throw new AppError('Blocking task not found', 404, 'TASK_NOT_FOUND');
  if (selfId && blocker.blocked_by_task_id === selfId) {
    throw new AppError('A task cannot block itself', 400, 'TASK_DEPENDENCY_CYCLE');
  }
  return blocker;
}

async function resolvePlacement(userId, payload, existing = null) {
  const hasProject = payload.project_id !== undefined;
  const hasColumn = payload.board_column_id !== undefined;
  if (!hasProject && !hasColumn) return null;

  let projectId = hasProject ? payload.project_id : existing?.project_id ?? null;
  if (projectId != null) {
    const project = await projectRepository.findByIdForUser(projectId, userId);
    if (!project) throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
  } else {
    projectId = null;
  }

  const projectChanged = hasProject && projectId !== (existing?.project_id ?? null);
  let columnId = hasColumn ? payload.board_column_id : existing?.board_column_id ?? null;
  if (!projectId) columnId = null;

  if (columnId != null) {
    const column = await projectRepository.findColumnForUser(columnId, userId, projectId);
    if (!column) throw new AppError('Column not found', 404, 'COLUMN_NOT_FOUND');
  }

  if (projectChanged && projectId != null && !hasColumn) {
    const columns = await projectRepository.listColumns(projectId, userId);
    columnId = columns[0]?.id ?? null;
  }

  return {
    projectId,
    columnId,
    columnChanged: hasColumn && columnId !== (existing?.board_column_id ?? null),
  };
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

  async meta(userId) {
    const [categories, tags] = await Promise.all([
      taskRepository.listCategoriesForUser(userId),
      taskRepository.listTaskTagsForUser(userId),
    ]);
    return { categories, tags };
  },

  async create(userId, payload) {
    validateStatus(payload.status);
    validatePriority(payload.priority);
    const title = sanitizeTitle(payload.title);
    if (!title) throw new AppError('Task title is required', 400, 'VALIDATION_ERROR');

    const startDate = cleanDate(payload.start_date) ?? null;
    const dueDate = cleanDate(payload.due_date) ?? null;
    validateDateRange(startDate, dueDate);

    let noteId = null;
    let autoCreatedNote = null;
    if (payload.note_id) {
      const note = await resolveNote(userId, payload.note_id);
      noteId = note.id;
    } else if (payload.create_note) {
      autoCreatedNote = await createLinkedNote(userId, title);
      noteId = autoCreatedNote.id;
    }

    const status = payload.status ?? 'pending';
    const subtasks = normalizeSubtasks(payload.subtasks);
    const requestedProgress = Number.isInteger(payload.progress) ? payload.progress : 0;
    const progress =
      status === 'completed'
        ? 100
        : subtaskProgress(subtasks) ?? Math.min(100, Math.max(0, requestedProgress));
    const tagNames = normalizeTaskTagNames(payload.task_tags);
    const placement = await resolvePlacement(userId, payload);
    const recurrenceRule = normalizeRecurrence(payload.recurrence_rule) ?? null;
    const recurrenceUntil = cleanDate(payload.recurrence_until) ?? null;
    const blocker = await resolveBlocker(userId, payload.blocked_by_task_id);

    const taskId = await taskRepository.runInTransaction(async (trx) => {
      const categoryId = await resolveTaskCategory(userId, payload, trx);
      const id = await taskRepository.create(
        {
          userId,
          noteId,
          projectId: placement?.projectId ?? null,
          columnId: placement?.columnId ?? null,
          categoryId: categoryId ?? null,
          title,
          description: payload.description ?? '',
          status,
          priority: cleanPriority(payload.priority),
          progress,
          startDate,
          dueDate,
          recurrenceRule,
          recurrenceUntil,
          blockedByTaskId: blocker?.id ?? null,
          completedAt: status === 'completed' ? new Date() : null,
        },
        trx,
      );
      await taskRepository.syncSubtasks(id, subtasks, trx);
      await taskRepository.syncTaskTags(id, userId, tagNames, trx);
      return id;
    });

    const task = await loadTask(userId, taskId);
    await taskRepository.recordActivity(taskId, userId, 'task.created', title);
    logger.info({ event: 'task.created', userId, taskId, noteId }, 'task created');
    emitToUser(userId, 'task:created', { task });
    return task;
  },

  async update(userId, taskId, payload) {
    const existing = ensureTask(await loadTask(userId, taskId));
    validateStatus(payload.status);
    validatePriority(payload.priority);

    const patch = {};
    const placement = await resolvePlacement(userId, payload, existing);
    if (placement) {
      if (placement.projectId !== (existing.project_id ?? null)) patch.project_id = placement.projectId;
      if (placement.columnId !== (existing.board_column_id ?? null)) patch.board_column_id = placement.columnId;
    }
    if (payload.title !== undefined) {
      const title = sanitizeTitle(payload.title);
      if (!title) throw new AppError('Task title is required', 400, 'VALIDATION_ERROR');
      patch.title = title;
    }
    if (payload.description !== undefined) patch.description = payload.description ?? '';
    if (payload.priority !== undefined) patch.priority = cleanPriority(payload.priority);
    if (payload.note_id !== undefined) {
      if (payload.note_id === null) {
        patch.note_id = null;
      } else {
        const note = await resolveNote(userId, payload.note_id);
        patch.note_id = note.id;
      }
    }
    if (payload.category_id !== undefined || payload.task_category !== undefined) {
      patch.category_id = (await resolveTaskCategory(userId, payload)) ?? null;
    }
    if (payload.start_date !== undefined) patch.start_date = cleanDate(payload.start_date);
    if (payload.due_date !== undefined) patch.due_date = cleanDate(payload.due_date);
    if (payload.recurrence_rule !== undefined) patch.recurrence_rule = normalizeRecurrence(payload.recurrence_rule);
    if (payload.recurrence_until !== undefined) patch.recurrence_until = cleanDate(payload.recurrence_until);
    if (payload.blocked_by_task_id !== undefined) {
      const blocker = await resolveBlocker(userId, payload.blocked_by_task_id, existing.id);
      patch.blocked_by_task_id = blocker?.id ?? null;
    }

    const nextStatus = payload.status !== undefined ? payload.status : existing.status;
    if (payload.status !== undefined) {
      patch.status = payload.status;
      patch.completed_at =
        payload.status === 'completed' ? existing.completed_at ?? new Date() : null;
    }
    if (placement?.columnChanged && placement.columnId != null) {
      const column = await projectRepository.findColumnForUser(
        placement.columnId,
        userId,
        placement.projectId,
      );
      if (column?.isDone) {
        patch.status = 'completed';
        patch.completed_at = existing.completed_at ?? new Date();
      } else if (existing.status === 'completed' && payload.status === undefined) {
        patch.status = 'in_progress';
        patch.completed_at = null;
      }
    }
    const effectiveStatus = patch.status !== undefined ? patch.status : nextStatus;
    const effectiveBlockerId =
      patch.blocked_by_task_id !== undefined
        ? patch.blocked_by_task_id
        : existing.blocked_by_task_id ?? null;
    if (effectiveStatus === 'completed' && existing.status !== 'completed' && effectiveBlockerId) {
      const blocker = await loadTask(userId, effectiveBlockerId);
      if (!blocker || blocker.status !== 'completed') {
        throw new AppError('Complete the blocking task first', 409, 'TASK_BLOCKED');
      }
    }

    const hasSubtaskChanges = payload.subtasks !== undefined;
    const nextSubtasks = hasSubtaskChanges
      ? normalizeSubtasks(payload.subtasks)
      : existing.subtasks ?? [];
    const hasTagChanges = payload.task_tags !== undefined;
    const tagNames = hasTagChanges ? normalizeTaskTagNames(payload.task_tags) : [];

    if (effectiveStatus === 'completed') {
      patch.progress = 100;
    } else if (payload.progress !== undefined) {
      patch.progress = payload.progress;
    } else if (hasSubtaskChanges) {
      const derived = subtaskProgress(nextSubtasks);
      if (derived !== null) patch.progress = derived;
      else if (existing.status === 'completed') patch.progress = 0;
    } else if (existing.status === 'completed' && payload.status !== undefined) {
      const derived = subtaskProgress(nextSubtasks);
      patch.progress = derived !== null ? derived : 0;
    } else if (existing.status === 'completed' && existing.progress === 100) {
      patch.progress = subtaskProgress(nextSubtasks) ?? 0;
    }

    const nextStart =
      patch.start_date !== undefined ? patch.start_date : existing.start_date ?? null;
    const nextDue = patch.due_date !== undefined ? patch.due_date : existing.due_date ?? null;
    validateDateRange(nextStart, nextDue);

    if (Object.keys(patch).length === 0 && !hasSubtaskChanges && !hasTagChanges) {
      throw new AppError('No fields to update', 400, 'NO_FIELDS');
    }

    await taskRepository.runInTransaction(async (trx) => {
      if (Object.keys(patch).length > 0) {
        await taskRepository.updateForUser(existing.id, userId, patch, trx);
      }
      if (hasSubtaskChanges) {
        await taskRepository.syncSubtasks(existing.id, nextSubtasks, trx);
      }
      if (hasTagChanges) {
        await taskRepository.syncTaskTags(existing.id, userId, tagNames, trx);
      }
    });

    const task = await loadTask(userId, existing.id);
    const becameCompleted = effectiveStatus === 'completed' && existing.status !== 'completed';
    await taskRepository.recordActivity(
      existing.id,
      userId,
      becameCompleted ? 'task.completed' : 'task.updated',
      payload.title ?? existing.title,
    );
    if (becameCompleted && task.recurrence_rule) {
      const anchor = task.due_date || new Date().toISOString().slice(0, 10);
      const nextDue = addRecurrence(anchor, task.recurrence_rule);
      if (nextDue && (!task.recurrence_until || nextDue <= task.recurrence_until)) {
        await taskService.create(userId, {
          title: task.title,
          description: task.description ?? '',
          status: 'pending',
          priority: task.priority ?? 'none',
          progress: 0,
          due_date: nextDue,
          note_id: task.note_id ?? null,
          project_id: task.project_id ?? null,
          task_category: task.task_category?.name,
          task_tags: (task.task_tags ?? []).map((tag) => tag.name),
          recurrence_rule: task.recurrence_rule,
          recurrence_until: task.recurrence_until ?? null,
          subtasks: (task.subtasks ?? []).map((item) => ({
            title: item.title,
            is_completed: false,
            position: item.position,
          })),
        });
      }
    }
    logger.info({ event: 'task.updated', userId, taskId: existing.id }, 'task updated');
    emitToUser(userId, 'task:updated', { task });
    return task;
  },


  async listComments(userId, taskId) {
    ensureTask(await loadTask(userId, taskId));
    return { comments: await taskRepository.listComments(taskId, userId) };
  },

  async addComment(userId, taskId, payload) {
    ensureTask(await loadTask(userId, taskId));
    const body = String(payload.body ?? '').trim();
    if (!body) throw new AppError('Comment cannot be empty', 400, 'VALIDATION_ERROR');
    if (body.length > 2000) throw new AppError('Comment is too long', 400, 'VALIDATION_ERROR');
    const comment = await taskRepository.addComment(taskId, userId, body);
    await taskRepository.recordActivity(taskId, userId, 'comment.added', body.slice(0, 120));
    return { comment };
  },

  async removeComment(userId, taskId, commentId) {
    ensureTask(await loadTask(userId, taskId));
    const removed = await taskRepository.removeComment(taskId, commentId, userId);
    if (!removed) throw new AppError('Comment not found', 404, 'COMMENT_NOT_FOUND');
    return { id: commentId };
  },

  async activity(userId, taskId) {
    ensureTask(await loadTask(userId, taskId));
    return { activity: await taskRepository.listActivity(taskId, userId) };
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

  async convertToNote(userId, taskId) {
    const existing = ensureTask(await loadTask(userId, taskId));
    const title = (sanitizeTitle(existing.title) || 'Untitled task').slice(0, 255);
    const content = taskToNoteHtml(existing);
    const hash = contentHash(title, content);

    const { noteId, linked } = await taskRepository.runInTransaction(async (trx) => {
      const [newNoteId] = await trx('notes').insert({
        user_id: userId,
        workspace_id: currentWorkspaceId(),
        title,
        content,
        folder_id: null,
        content_hash: hash,
        is_pinned: 0,
        is_favorite: 0,
      });
      let linkedNow = false;
      if (!existing.note_id) {
        await taskRepository.updateForUser(existing.id, userId, { note_id: newNoteId }, trx);
        linkedNow = true;
      }
      return { noteId: newNoteId, linked: linkedNow };
    });

    const [note, task] = await Promise.all([
      noteRepository.findByIdForUser(noteId, userId),
      loadTask(userId, existing.id),
    ]);
    logger.info(
      { event: 'task.converted_to_note', userId, taskId: existing.id, noteId },
      'task converted to note',
    );
    emitToUser(userId, 'note:created', { note });
    if (linked) emitToUser(userId, 'task:updated', { task });
    return { task, note, linked };
  },

  async duplicate(userId, taskId) {
    const existing = ensureTask(await loadTask(userId, taskId));
    const title = sanitizeTitle(`${existing.title} (copy)`).slice(0, 255);

    const newId = await taskRepository.runInTransaction(async (trx) => {
      const id = await taskRepository.create(
        {
          userId,
          noteId: existing.note_id ?? null,
          projectId: existing.project_id ?? null,
          columnId: existing.board_column_id ?? null,
          categoryId: existing.category_id ?? null,
          title,
          description: existing.description ?? '',
          status: 'pending',
          priority: cleanPriority(existing.priority),
          progress: 0,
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
      await taskRepository.syncTaskTags(
        id,
        userId,
        (existing.task_tags ?? []).map((tag) => tag.name),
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
