import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const TASK_COLUMNS = [
  'tasks.id',
  'tasks.user_id',
  'tasks.note_id',
  'tasks.project_id',
  'tasks.board_column_id',
  'tasks.category_id',
  'tasks.title',
  'tasks.description',
  'tasks.status',
  'tasks.priority',
  'tasks.progress',
  'tasks.start_date',
  'tasks.due_date',
  'tasks.recurrence_rule',
  'tasks.recurrence_until',
  'tasks.blocked_by_task_id',
  'tasks.completed_at',
  'tasks.archived_at',
  'tasks.deleted_at',
  'tasks.created_at',
  'tasks.updated_at',
];

const PRIORITY_RANK = (alias = 'tasks') =>
  `CASE ${alias}.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3 ELSE 4 END`;

function escapeLike(value) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function toSubtask(row) {
  return {
    id: row.id,
    title: row.title,
    is_completed: Boolean(row.is_completed),
    position: row.position,
    parent_id: row.parent_id ?? null,
  };
}

async function hydrate(rows, trx = db) {
  if (rows.length === 0) return [];

  const taskIds = [...new Set(rows.map((row) => row.id))];
  const noteIds = [...new Set(rows.map((row) => row.note_id).filter(Boolean))];

  const subtaskRows = await trx('task_checklist_items')
    .select('id', 'task_id', 'title', 'is_completed', 'position', 'parent_id')
    .whereIn('task_id', taskIds)
    .orderBy('position', 'asc')
    .orderBy('id', 'asc');
  const subtasksByTask = new Map();
  for (const row of subtaskRows) {
    const list = subtasksByTask.get(row.task_id) ?? [];
    list.push(toSubtask(row));
    subtasksByTask.set(row.task_id, list);
  }

  const notes = noteIds.length
    ? await trx('notes')
        .select('notes.id', 'notes.title', 'notes.folder_id')
        .whereIn('notes.id', noteIds)
    : [];
  const noteById = new Map(notes.map((note) => [note.id, note]));

  const folderIds = [...new Set(notes.map((note) => note.folder_id).filter(Boolean))];
  const folders = folderIds.length
    ? await trx('folders').select('id', 'name').whereIn('id', folderIds)
    : [];
  const folderName = new Map(folders.map((folder) => [folder.id, folder.name]));

  const tagLinks = noteIds.length
    ? await trx('note_tags')
        .join('tags', 'tags.id', 'note_tags.tag_id')
        .select('note_tags.note_id', 'tags.id', 'tags.name')
        .whereIn('note_tags.note_id', noteIds)
        .orderBy('tags.name', 'asc')
    : [];
  const tagsByNote = new Map();
  for (const link of tagLinks) {
    const list = tagsByNote.get(link.note_id) ?? [];
    list.push({ id: link.id, name: link.name });
    tagsByNote.set(link.note_id, list);
  }

  const categoryIds = [...new Set(rows.map((row) => row.category_id).filter(Boolean))];
  const taskCategories = categoryIds.length
    ? await trx('task_categories')
        .select('id', 'name', 'color')
        .whereIn('id', categoryIds)
    : [];
  const taskCategoryById = new Map(taskCategories.map((category) => [category.id, category]));

  const taskTagLinks = taskIds.length
    ? await trx('task_tag_links')
        .join('task_tags', 'task_tags.id', 'task_tag_links.tag_id')
        .select('task_tag_links.task_id', 'task_tags.id', 'task_tags.name', 'task_tags.color')
        .whereIn('task_tag_links.task_id', taskIds)
        .orderBy('task_tags.name', 'asc')
    : [];
  const taskTagsByTask = new Map();
  for (const link of taskTagLinks) {
    const list = taskTagsByTask.get(link.task_id) ?? [];
    list.push({ id: link.id, name: link.name, color: link.color ?? null });
    taskTagsByTask.set(link.task_id, list);
  }

  return rows.map((row) => {
    const note = noteById.get(row.note_id) ?? null;
    const category = note?.folder_id ? folderName.get(note.folder_id) ?? null : null;
    const tags = tagsByNote.get(row.note_id) ?? [];
    const subtasks = subtasksByTask.get(row.id) ?? [];
    const completedSubtaskCount = subtasks.filter((item) => item.is_completed).length;
    const progress = Number(row.progress ?? 0);
    let completionPercentage = progress;
    if (row.status === 'completed') completionPercentage = 100;
    else if (subtasks.length > 0) {
      completionPercentage = Math.round((completedSubtaskCount / subtasks.length) * 100);
    }
    const {
      project_id,
      board_column_id,
      recurrence_rule,
      recurrence_until,
      blocked_by_task_id,
      ...base
    } = row;
    return {
      ...base,
      ...(project_id != null ? { project_id } : {}),
      ...(board_column_id != null ? { board_column_id } : {}),
      ...(recurrence_rule != null ? { recurrence_rule } : {}),
      ...(recurrence_until != null ? { recurrence_until: String(recurrence_until).slice(0, 10) } : {}),
      ...(blocked_by_task_id != null ? { blocked_by_task_id } : {}),
      priority: row.priority ?? 'none',
      progress,
      completion_percentage: completionPercentage,
      note: note
        ? { id: note.id, title: note.title, category, tags }
        : null,
      note_title: note?.title ?? null,
      category,
      tags,
      category_id: row.category_id ?? null,
      task_category: row.category_id
        ? taskCategoryById.get(row.category_id) ?? null
        : null,
      task_tags: taskTagsByTask.get(row.id) ?? [],
      subtasks,
      subtask_count: subtasks.length,
      completed_subtask_count: completedSubtaskCount,
    };
  });
}

function applyFilters(query, filters, userId) {
  const {
    search,
    view = 'active',
    status,
    priority,
    due,
    category,
    tag,
    task_category: taskCategory,
    task_tag: taskTag,
    project_id: projectId,
    board_column_id: boardColumnId,
  } = filters;

  if (view === 'trash') {
    query.whereNotNull('tasks.deleted_at');
  } else {
    query.whereNull('tasks.deleted_at');
    if (view === 'archive') {
      query.whereNotNull('tasks.archived_at');
    } else {
      query.whereNull('tasks.archived_at');
      if (view === 'week') {
        query.whereNotNull('tasks.due_date')
          .andWhereRaw('tasks.due_date BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL 6 DAY)');
      }
      if (view === 'today') {
        query.andWhere(function todayGroup() {
          this.where('tasks.status', 'in_progress').orWhere(function todayDue() {
            this.whereNotNull('tasks.due_date')
              .andWhereRaw('tasks.due_date <= CURDATE()')
              .andWhereNot('tasks.status', 'completed');
          });
        });
      }
    }
  }

  if (projectId) query.andWhere('tasks.project_id', projectId);
  if (boardColumnId) query.andWhere('tasks.board_column_id', boardColumnId);
  if (status) query.andWhere('tasks.status', status);
  if (priority) {
    if (priority === 'none') query.whereNull('tasks.priority');
    else query.andWhere('tasks.priority', priority);
  }

  if (due === 'overdue') {
    query.whereNotNull('tasks.due_date')
      .andWhereRaw('tasks.due_date < CURDATE()')
      .andWhereNot('tasks.status', 'completed');
  } else if (due === 'today') {
    query.whereNotNull('tasks.due_date')
      .andWhereRaw('tasks.due_date = CURDATE()')
      .andWhereNot('tasks.status', 'completed');
  } else if (due === 'upcoming') {
    query.whereNotNull('tasks.due_date')
      .andWhereRaw('tasks.due_date > CURDATE()')
      .andWhereRaw('tasks.due_date <= DATE_ADD(CURDATE(), INTERVAL 7 DAY)')
      .andWhereNot('tasks.status', 'completed');
  } else if (due === 'none') {
    query.whereNull('tasks.due_date');
  }

  if (category) {
    query.whereExists(function categoryFilter() {
      this.select(db.raw('1'))
        .from('notes')
        .join('folders', 'folders.id', 'notes.folder_id')
        .whereRaw('notes.id = tasks.note_id')
        .andWhere('folders.id', category)
        .andWhere('folders.user_id', userId);
    });
  }

  if (taskCategory) {
    query.andWhere('tasks.category_id', taskCategory);
    query.whereExists(function taskCategoryFilter() {
      this.select(db.raw('1'))
        .from('task_categories')
        .whereRaw('task_categories.id = tasks.category_id')
        .andWhere('task_categories.id', taskCategory)
        .andWhere('task_categories.user_id', userId);
    });
  }

  if (tag) {
    query.whereExists(function tagFilter() {
      this.select(db.raw('1'))
        .from('notes')
        .join('note_tags', 'note_tags.note_id', 'notes.id')
        .join('tags', 'tags.id', 'note_tags.tag_id')
        .whereRaw('notes.id = tasks.note_id')
        .andWhere('notes.user_id', userId)
        .andWhere('tags.id', tag)
        .andWhere('tags.user_id', userId);
    });
  }

  if (taskTag) {
    query.whereExists(function taskTagFilter() {
      this.select(db.raw('1'))
        .from('task_tag_links')
        .join('task_tags', 'task_tags.id', 'task_tag_links.tag_id')
        .whereRaw('task_tag_links.task_id = tasks.id')
        .andWhere('task_tag_links.tag_id', taskTag)
        .andWhere('task_tags.user_id', userId);
    });
  }

  if (search) {
    const term = search.trim();
    if (term) {
      const like = `%${escapeLike(term)}%`;
      query.where(function searchGroup() {
        this.where('tasks.title', 'like', like)
          .orWhere('tasks.description', 'like', like)
          .orWhereExists(function noteSearch() {
            this.select(db.raw('1'))
              .from('notes')
              .whereRaw('notes.id = tasks.note_id')
              .andWhere('notes.title', 'like', like);
          })
          .orWhereExists(function taskCategorySearch() {
            this.select(db.raw('1'))
              .from('task_categories')
              .whereRaw('task_categories.id = tasks.category_id')
              .andWhere('task_categories.user_id', userId)
              .andWhere('task_categories.name', 'like', like);
          })
          .orWhereExists(function taskTagSearch() {
            this.select(db.raw('1'))
              .from('task_tag_links')
              .join('task_tags', 'task_tags.id', 'task_tag_links.tag_id')
              .whereRaw('task_tag_links.task_id = tasks.id')
              .andWhere('task_tags.user_id', userId)
              .andWhere('task_tags.name', 'like', like);
          })
          .orWhereExists(function subtaskSearch() {
            this.select(db.raw('1'))
              .from('task_checklist_items')
              .whereRaw('task_checklist_items.task_id = tasks.id')
              .andWhere('task_checklist_items.title', 'like', like);
          });
      });
    }
  }

  return query;
}

function applySort(query, sort) {
  const priorityAsc = PRIORITY_RANK();
  switch (sort) {
    case 'due_desc':
      query.orderByRaw('tasks.due_date IS NULL ASC').orderBy('tasks.due_date', 'desc');
      query.orderByRaw(`${priorityAsc} ASC`);
      break;
    case 'priority_desc':
      query.orderByRaw(`${priorityAsc} ASC`);
      query.orderByRaw('tasks.due_date IS NULL ASC').orderBy('tasks.due_date', 'asc');
      break;
    case 'priority_asc':
      query.orderByRaw(
        "CASE tasks.priority WHEN 'low' THEN 1 WHEN 'medium' THEN 2 WHEN 'high' THEN 3 WHEN 'urgent' THEN 4 ELSE 0 END ASC",
      );
      break;
    case 'title_asc':
      query.orderBy('tasks.title', 'asc');
      break;
    case 'created_desc':
      query.orderBy('tasks.created_at', 'desc');
      break;
    case 'created_asc':
      query.orderBy('tasks.created_at', 'asc');
      break;
    case 'updated_desc':
      query.orderBy('tasks.updated_at', 'desc');
      break;
    case 'updated_asc':
      query.orderBy('tasks.updated_at', 'asc');
      break;
    case 'due_asc':
    default:
      query.orderByRaw('tasks.due_date IS NULL ASC').orderBy('tasks.due_date', 'asc');
      query.orderByRaw(`${priorityAsc} ASC`);
      break;
  }
  return query.orderBy('tasks.id', 'desc');
}

export const taskRepository = {
  runInTransaction(fn) {
    return db.transaction(fn);
  },

  async create(data, trx = db) {
    const [id] = await trx('tasks').insert({
      user_id: data.userId,
      workspace_id: currentWorkspaceId(),
      note_id: data.noteId ?? null,
      project_id: data.projectId ?? null,
      board_column_id: data.columnId ?? null,
      category_id: data.categoryId ?? null,
      title: data.title,
      description: data.description ?? null,
      status: data.status,
      priority: data.priority ?? null,
      progress: data.progress ?? 0,
      start_date: data.startDate ?? null,
      due_date: data.dueDate ?? null,
      recurrence_rule: data.recurrenceRule ?? null,
      recurrence_until: data.recurrenceUntil ?? null,
      blocked_by_task_id: data.blockedByTaskId ?? null,
      completed_at: data.completedAt ?? null,
    });
    return id;
  },

  async updateForUser(id, userId, patch, trx = db) {
    const query = trx('tasks')
      .where({ id, user_id: userId })
      .whereNull('deleted_at');
    scopeWorkspace(query, 'tasks');
    return query.update(patch);
  },

  async syncSubtasks(taskId, subtasks = [], trx = db) {
    const existing = await trx('task_checklist_items')
      .select('id')
      .where('task_id', taskId);
    const existingIds = new Set(existing.map((row) => row.id));
    const keep = new Set();

    for (const [index, item] of subtasks.entries()) {
      const position = Number.isInteger(item.position) ? item.position : index;
      const payload = {
        title: item.title,
        is_completed: item.is_completed ? 1 : 0,
        position,
        parent_id: item.parent_id ?? null,
      };
      if (item.id && existingIds.has(item.id)) {
        await trx('task_checklist_items')
          .where({ id: item.id, task_id: taskId })
          .update(payload);
        keep.add(item.id);
      } else {
        const [newId] = await trx('task_checklist_items').insert({
          task_id: taskId,
          ...payload,
        });
        keep.add(newId);
      }
    }

    const toDelete = [...existingIds].filter((id) => !keep.has(id));
    if (toDelete.length > 0) {
      await trx('task_checklist_items')
        .where({ task_id: taskId })
        .whereIn('id', toDelete)
        .del();
    }
  },

  async findByIdForUser(id, userId, { includeDeleted = false, trx = db } = {}) {
    const query = trx('tasks').select(TASK_COLUMNS).where({
      'tasks.id': id,
      'tasks.user_id': userId,
    });
    scopeWorkspace(query, 'tasks');
    if (!includeDeleted) query.whereNull('tasks.deleted_at');
    const row = await query.first();
    if (!row) return null;
    const [task] = await hydrate([row], trx);
    return task;
  },

  async listForUser(userId, filters) {
    const { page = 1, limit = 200, sort = 'due_asc' } = filters;
    const base = applyFilters(db('tasks').where('tasks.user_id', userId), filters, userId);
    scopeWorkspace(base, 'tasks');
    const [{ total }] = await base.clone().count({ total: 'tasks.id' });
    const query = applySort(base.clone().select(TASK_COLUMNS), sort);
    const rows = await query.limit(limit).offset((page - 1) * limit);
    return { rows: await hydrate(rows), total: Number(total) };
  },

  async countsForUser(userId) {
    const activeQuery = db('tasks')
      .where({ user_id: userId })
      .whereNull('deleted_at')
      .whereNull('archived_at');
    scopeWorkspace(activeQuery, 'tasks');
    const activeRow = await activeQuery
      .select(
        db.raw("SUM(status = 'pending') AS pending_count"),
        db.raw("SUM(status = 'in_progress') AS in_progress_count"),
        db.raw("SUM(status = 'completed') AS completed_count"),
        db.raw(
          "SUM(status <> 'completed' AND due_date IS NOT NULL AND due_date < CURDATE()) AS overdue_count",
        ),
        db.raw(
          "SUM(status <> 'completed' AND due_date IS NOT NULL AND due_date = CURDATE()) AS due_today_count",
        ),
        db.raw(
          "SUM(status <> 'completed' AND due_date IS NOT NULL AND due_date > CURDATE() AND due_date <= DATE_ADD(CURDATE(), INTERVAL 7 DAY)) AS upcoming_count",
        ),
        db.raw(
          "SUM(status <> 'completed' AND (status = 'in_progress' OR (due_date IS NOT NULL AND due_date <= CURDATE()))) AS today_count",
        ),
      )
      .first();

    const archivedQuery = db('tasks')
      .where({ user_id: userId })
      .whereNull('deleted_at')
      .whereNotNull('archived_at');
    scopeWorkspace(archivedQuery, 'tasks');
    const archived = await archivedQuery.count({ count: 'id' }).first();
    const trashQuery = db('tasks')
      .where({ user_id: userId })
      .whereNotNull('deleted_at');
    scopeWorkspace(trashQuery, 'tasks');
    const trash = await trashQuery.count({ count: 'id' }).first();

    const pending = Number(activeRow?.pending_count ?? 0);
    const inProgress = Number(activeRow?.in_progress_count ?? 0);
    const completed = Number(activeRow?.completed_count ?? 0);
    const activeTotal = pending + inProgress + completed;

    return {
      counts: {
        active: activeTotal,
        pending,
        in_progress: inProgress,
        completed,
        overdue: Number(activeRow?.overdue_count ?? 0),
        due_today: Number(activeRow?.due_today_count ?? 0),
        upcoming: Number(activeRow?.upcoming_count ?? 0),
        today: Number(activeRow?.today_count ?? 0),
        archive: Number(archived?.count ?? 0),
        trash: Number(trash?.count ?? 0),
      },
      completionRate: activeTotal > 0 ? Math.round((completed / activeTotal) * 100) : 0,
    };
  },

  async upcomingForUser(userId, limit = 5) {
    const query = db('tasks')
      .select(TASK_COLUMNS)
      .where({ 'tasks.user_id': userId })
      .whereNull('tasks.deleted_at')
      .whereNull('tasks.archived_at')
      .whereNot('tasks.status', 'completed')
      .whereNotNull('tasks.due_date');
    scopeWorkspace(query, 'tasks');
    const rows = await query
      .orderBy('tasks.due_date', 'asc')
      .orderByRaw(`${PRIORITY_RANK()} ASC`)
      .orderBy('tasks.id', 'desc')
      .limit(limit);
    return hydrate(rows);
  },

  async countForNote(noteId) {
    const query = db('tasks').where('note_id', noteId);
    scopeWorkspace(query, 'tasks');
    const row = await query.count({ count: 'id' }).first();
    return Number(row?.count ?? 0);
  },

  async listCategoriesForUser(userId, trx = db) {
    const query = trx('task_categories').select('id', 'name', 'color').where('user_id', userId);
    scopeWorkspace(query, 'task_categories');
    return query.orderBy('name', 'asc');
  },

  async listTaskTagsForUser(userId, trx = db) {
    const query = trx('task_tags').select('id', 'name', 'color').where('user_id', userId);
    scopeWorkspace(query, 'task_tags');
    return query.orderBy('name', 'asc');
  },

  async findCategoryByIdForUser(id, userId, trx = db) {
    const query = trx('task_categories').where({ id, user_id: userId });
    scopeWorkspace(query, 'task_categories');
    return query.first();
  },

  async findCategoryByNameForUser(userId, name, trx = db) {
    const query = trx('task_categories')
      .where('user_id', userId)
      .whereRaw('LOWER(name) = ?', [name.toLowerCase()]);
    scopeWorkspace(query, 'task_categories');
    return query.first();
  },

  async listComments(taskId, userId) {
    const query = db('task_comments')
      .select('id', 'task_id', 'body', 'created_at', 'updated_at')
      .where({ task_id: taskId, user_id: userId });
    scopeWorkspace(query, 'task_comments');
    const rows = await query.orderBy('created_at', 'asc').orderBy('id', 'asc');
    return rows.map((row) => ({
      id: row.id,
      taskId: row.task_id,
      body: row.body,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  },

  async addComment(taskId, userId, body) {
    const [id] = await db('task_comments').insert({
      task_id: taskId,
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      body,
    });
    const query = db('task_comments')
      .select('id', 'task_id', 'body', 'created_at', 'updated_at')
      .where({ id, task_id: taskId, user_id: userId });
    scopeWorkspace(query, 'task_comments');
    const row = await query.first();
    return { id: row.id, taskId: row.task_id, body: row.body, createdAt: row.created_at, updatedAt: row.updated_at };
  },

  async removeComment(taskId, commentId, userId) {
    const query = db('task_comments').where({ id: commentId, task_id: taskId, user_id: userId });
    scopeWorkspace(query, 'task_comments');
    return query.del();
  },

  async recordActivity(taskId, userId, action, detail = null, trx = db) {
    try {
      await trx('task_activity').insert({
        task_id: taskId,
        user_id: userId,
        workspace_id: currentWorkspaceId(),
        action,
        detail: detail ? String(detail).slice(0, 500) : null,
      });
    } catch {
      // Activity is a secondary audit write and must never break the primary task update.
    }
  },

  async listActivity(taskId, userId, limit = 50) {
    const query = db('task_activity')
      .select('id', 'action', 'detail', 'created_at')
      .where({ task_id: taskId, user_id: userId });
    scopeWorkspace(query, 'task_activity');
    const rows = await query.orderBy('created_at', 'desc').orderBy('id', 'desc').limit(limit);
    return rows.map((row) => ({ id: row.id, action: row.action, detail: row.detail ?? null, createdAt: row.created_at }));
  },

  async createCategoryForUser(userId, name, trx = db) {
    const [id] = await trx('task_categories').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
    });
    return trx('task_categories').where({ id, user_id: userId }).first();
  },

  async findTagByIdForUser(id, userId, trx = db) {
    const query = trx('task_tags').where({ id, user_id: userId });
    scopeWorkspace(query, 'task_tags');
    return query.first();
  },

  async findTagByNameForUser(userId, name, trx = db) {
    const query = trx('task_tags')
      .where('user_id', userId)
      .whereRaw('LOWER(name) = ?', [name.toLowerCase()]);
    scopeWorkspace(query, 'task_tags');
    return query.first();
  },

  async createTagForUser(userId, name, trx = db) {
    const [id] = await trx('task_tags').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
    });
    return trx('task_tags').where({ id, user_id: userId }).first();
  },

  async syncTaskTags(taskId, userId, tagNames = [], trx = db) {
    const desiredIds = [];
    for (const rawName of tagNames) {
      const name = String(rawName ?? '').trim();
      if (!name) continue;
      let tag = await this.findTagByNameForUser(userId, name, trx);
      if (!tag) tag = await this.createTagForUser(userId, name, trx);
      if (!desiredIds.includes(tag.id)) desiredIds.push(tag.id);
    }

    const existing = await trx('task_tag_links')
      .select('tag_id')
      .where('task_id', taskId);
    const existingIds = existing.map((row) => row.tag_id);

    const toDelete = existingIds.filter((id) => !desiredIds.includes(id));
    if (toDelete.length > 0) {
      await trx('task_tag_links')
        .where('task_id', taskId)
        .whereIn('tag_id', toDelete)
        .del();
    }

    const toAdd = desiredIds.filter((id) => !existingIds.includes(id));
    if (toAdd.length > 0) {
      await trx('task_tag_links').insert(
        toAdd.map((tagId) => ({ task_id: taskId, tag_id: tagId })),
      );
    }

    return desiredIds;
  },

  async listIdsForUser(userId, ids, { includeDeleted = false } = {}) {
    const query = db('tasks')
      .select(TASK_COLUMNS)
      .where('tasks.user_id', userId)
      .whereIn('tasks.id', ids);
    scopeWorkspace(query, 'tasks');
    if (!includeDeleted) query.whereNull('tasks.deleted_at');
    return hydrate(await query);
  },

  async softDelete(id, userId) {
    const query = db('tasks')
      .where({ id, user_id: userId })
      .whereNull('deleted_at');
    scopeWorkspace(query, 'tasks');
    return query.update({ deleted_at: db.fn.now() });
  },

  async restore(id, userId) {
    const query = db('tasks')
      .where({ id, user_id: userId })
      .whereNotNull('deleted_at');
    scopeWorkspace(query, 'tasks');
    return query.update({ deleted_at: null });
  },

  async setArchived(id, userId, archived) {
    const query = db('tasks')
      .where({ id, user_id: userId })
      .whereNull('deleted_at');
    scopeWorkspace(query, 'tasks');
    return query.update({ archived_at: archived ? db.fn.now() : null });
  },

  async permanentDelete(id, userId) {
    const query = db('tasks').where({ id, user_id: userId });
    scopeWorkspace(query, 'tasks');
    return query.del();
  },

  async bulkSet(userId, ids, patch) {
    const query = db('tasks').where('user_id', userId).whereIn('id', ids);
    scopeWorkspace(query, 'tasks');
    return query.update(patch);
  },
};

export default taskRepository;
