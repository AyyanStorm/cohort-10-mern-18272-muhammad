import { logger } from '../config/logger.js';
import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import searchRepository, { MAX_SAVED_SEARCHES } from '../repositories/searchRepository.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';
import { AppError } from '../utils/AppError.js';

const DUPLICATE_ENTRY = 'ER_DUP_ENTRY';

function isDuplicate(error) {
  return error?.code === DUPLICATE_ENTRY || error?.errno === 1062;
}

function cleanName(raw) {
  const name = String(raw ?? '').trim();
  if (!name) throw new AppError('Saved search name is required', 400, 'VALIDATION_ERROR');
  if (name.length > 80) {
    throw new AppError('Saved search name must be at most 80 characters', 400, 'VALIDATION_ERROR');
  }
  return name;
}

function cleanQuery(raw) {
  return String(raw ?? '').trim().slice(0, 200);
}

function cleanFilters(filters) {
  if (!filters || typeof filters !== 'object' || Array.isArray(filters)) return {};
  return filters;
}

function ensureOwnership(item) {
  if (!item) throw new AppError('Saved search not found', 404, 'SAVED_SEARCH_NOT_FOUND');
  return item;
}

export const searchService = {
  async listSaved(userId) {
    return { savedSearches: await searchRepository.listSaved(userId) };
  },

  async createSaved(userId, payload) {
    const count = await searchRepository.countSaved(userId);
    if (count >= MAX_SAVED_SEARCHES) {
      throw new AppError(
        `You can keep up to ${MAX_SAVED_SEARCHES} saved searches`,
        400,
        'SAVED_SEARCH_LIMIT',
      );
    }

    const name = cleanName(payload.name);
    const duplicate = await searchRepository.findSavedByName(userId, name);
    if (duplicate) {
      throw new AppError('A saved search with that name already exists', 409, 'SAVED_SEARCH_EXISTS');
    }

    try {
      const savedSearch = await searchRepository.createSaved({
        userId,
        name,
        query: cleanQuery(payload.query),
        filters: cleanFilters(payload.filters),
      });
      logger.info(
        { event: 'search.saved.created', userId, savedSearchId: savedSearch.id },
        'saved search created',
      );
      return { savedSearch };
    } catch (error) {
      if (isDuplicate(error)) {
        throw new AppError('A saved search with that name already exists', 409, 'SAVED_SEARCH_EXISTS');
      }
      throw error;
    }
  },

  async updateSaved(userId, id, payload) {
    const existing = ensureOwnership(await searchRepository.findSavedById(id, userId));
    const patch = {};

    if (payload.name !== undefined) {
      const name = cleanName(payload.name);
      const duplicate = await searchRepository.findSavedByName(userId, name);
      if (duplicate && duplicate.id !== existing.id) {
        throw new AppError(
          'A saved search with that name already exists',
          409,
          'SAVED_SEARCH_EXISTS',
        );
      }
      patch.name = name;
    }
    if (payload.query !== undefined) patch.query = cleanQuery(payload.query);
    if (payload.filters !== undefined) patch.filters = cleanFilters(payload.filters);

    if (Object.keys(patch).length === 0) {
      throw new AppError('No fields to update', 400, 'NO_FIELDS');
    }

    try {
      const savedSearch = await searchRepository.updateSaved(id, userId, patch);
      logger.info({ event: 'search.saved.updated', userId, savedSearchId: id }, 'saved search updated');
      return { savedSearch };
    } catch (error) {
      if (isDuplicate(error)) {
        throw new AppError('A saved search with that name already exists', 409, 'SAVED_SEARCH_EXISTS');
      }
      throw error;
    }
  },

  async deleteSaved(userId, id) {
    ensureOwnership(await searchRepository.findSavedById(id, userId));
    await searchRepository.deleteSaved(id, userId);
    logger.info({ event: 'search.saved.deleted', userId, savedSearchId: id }, 'saved search deleted');
  },

  async listHistory(userId) {
    return { history: await searchRepository.listHistory(userId) };
  },

  async recordHistory(userId, payload) {
    const query = cleanQuery(payload.query);
    if (!query) throw new AppError('Search query is required', 400, 'VALIDATION_ERROR');
    const item = await searchRepository.recordHistory({
      userId,
      query,
      filters: cleanFilters(payload.filters),
    });
    return { historyItem: item };
  },

  async clearHistory(userId) {
    await searchRepository.clearHistory(userId);
  },


  async universal(userId, query) {
    const q = String(query.q ?? '').trim().slice(0, 120);
    if (!q) return { results: { notes: [], tasks: [], projects: [], events: [] } };
    const term = `%${q.replace(/[%_]/g, '\\$&')}%`;
    const noteQuery = db('notes').select('id', 'title', 'note_type', 'updated_at').where({ user_id: userId }).whereNull('deleted_at').whereRaw('(notes.title LIKE ? OR notes.content LIKE ?)', [term, term]);
    scopeWorkspace(noteQuery, 'notes');
    const taskQuery = db('tasks').select('id', 'title', 'status', 'due_date').where({ user_id: userId }).whereNull('deleted_at').andWhere('title', 'like', term);
    scopeWorkspace(taskQuery, 'tasks');
    const projectQuery = db('projects').select('id', 'name', 'status').where({ user_id: userId }).whereNull('archived_at').andWhere('name', 'like', term);
    scopeWorkspace(projectQuery, 'projects');
    const eventQuery = db('events').select('id', 'title', 'start_at').where({ user_id: userId }).andWhere('title', 'like', term);
    scopeWorkspace(eventQuery, 'events');
    const [notes, tasks, projects, events, documentResults] = await Promise.all([
      noteQuery.orderBy('updated_at', 'desc').limit(8),
      taskQuery.orderBy('updated_at', 'desc').limit(8),
      projectQuery.orderBy('updated_at', 'desc').limit(8),
      eventQuery.orderBy('start_at', 'asc').limit(8),
      this.documents(userId, { q, limit: 5 }),
    ]);
    return {
      results: {
        notes: notes.map((note) => ({ id: note.id, title: note.title, noteType: note.note_type ?? 'note', updatedAt: note.updated_at })),
        tasks: tasks.map((task) => ({ id: task.id, title: task.title, status: task.status, dueDate: task.due_date ? String(task.due_date).slice(0, 10) : null })),
        projects: projects.map((project) => ({ id: project.id, name: project.name, status: project.status })),
        events: events.map((event) => ({ id: event.id, title: event.title, startAt: event.start_at })),
        documents: documentResults.documents,
        transcripts: documentResults.transcripts,
      },
    };
  },

  async documents(userId, query = {}) {
    const q = String(query.q ?? '').trim().slice(0, 120);
    if (!q) return { documents: [], transcripts: [] };
    const limit = Math.min(50, Math.max(1, Number(query.limit) || 20));
    const kind = query.kind || 'all';
    const term = `%${q.replace(/[%_]/g, '\\$&')}%`;
    const workspaceId = currentWorkspaceId();
    const docList = [];
    const transcriptList = [];
    if (kind === 'all' || kind === 'document') {
      const docQuery = db('attachment_texts')
        .join('note_attachments', 'note_attachments.id', 'attachment_texts.attachment_id')
        .join('notes', 'notes.id', 'note_attachments.note_id')
        .select('attachment_texts.attachment_id', 'note_attachments.note_id', 'note_attachments.original_name', 'note_attachments.mime_type', 'note_attachments.file_category', 'attachment_texts.content', 'attachment_texts.source', 'attachment_texts.page_count', 'attachment_texts.updated_at', 'notes.title as note_title')
        .where('attachment_texts.user_id', userId)
        .where('notes.user_id', userId)
        .whereNull('notes.deleted_at')
        .andWhere((builder) => builder.where('attachment_texts.content', 'like', term).orWhere('note_attachments.original_name', 'like', term));
      if (query.category) docQuery.andWhere('note_attachments.file_category', query.category);
      if (workspaceId) docQuery.andWhere((builder) => builder.where('notes.workspace_id', workspaceId).orWhereNull('notes.workspace_id'));
      const rows = await docQuery.orderBy('attachment_texts.updated_at', 'desc').limit(limit);
      for (const row of rows) {
        const content = String(row.content || '');
        const title = row.original_name || 'Document';
        const index = content.toLowerCase().indexOf(q.toLowerCase());
        const titleMatch = title.toLowerCase().includes(q.toLowerCase());
        const start = index > 60 ? index - 60 : 0;
        const snippetBase = index >= 0 ? content.slice(start, start + 200) : content.slice(0, 180);
        const snippet = `${start > 0 ? '…' : ''}${snippetBase}${(index >= 0 ? start + 200 : 180) < content.length ? '…' : ''}`.trim();
        docList.push({
          attachmentId: row.attachment_id,
          noteId: row.note_id,
          noteTitle: row.note_title || '',
          title,
          mimeType: row.mime_type,
          category: row.file_category,
          source: row.source,
          pageCount: row.page_count ?? null,
          snippet: titleMatch && index < 0 ? title : snippet,
          updatedAt: row.updated_at,
        });
      }
    }
    if (kind === 'all' || kind === 'transcript') {
      const transcriptQuery = db('transcripts')
        .join('notes', 'notes.id', 'transcripts.note_id')
        .leftJoin('note_attachments', 'note_attachments.id', 'transcripts.attachment_id')
        .select('transcripts.id', 'transcripts.attachment_id', 'transcripts.note_id', 'transcripts.title', 'transcripts.language', 'transcripts.status', 'transcripts.content', 'transcripts.updated_at', 'notes.title as note_title', 'note_attachments.original_name')
        .where('transcripts.user_id', userId)
        .where('notes.user_id', userId)
        .whereNull('notes.deleted_at')
        .andWhere((builder) => builder.where('transcripts.content', 'like', term).orWhere('transcripts.title', 'like', term));
      if (workspaceId) transcriptQuery.andWhere((builder) => builder.where('transcripts.workspace_id', workspaceId).orWhereNull('transcripts.workspace_id'));
      const rows = await transcriptQuery.orderBy('transcripts.updated_at', 'desc').limit(limit);
      for (const row of rows) {
        const content = String(row.content || '');
        const index = content.toLowerCase().indexOf(q.toLowerCase());
        const start = index > 60 ? index - 60 : 0;
        const snippetBase = index >= 0 ? content.slice(start, start + 200) : content.slice(0, 180);
        const snippet = `${start > 0 ? '…' : ''}${snippetBase}${(index >= 0 ? start + 200 : 180) < content.length ? '…' : ''}`.trim();
        transcriptList.push({
          id: row.id,
          attachmentId: row.attachment_id,
          noteId: row.note_id,
          noteTitle: row.note_title || '',
          title: row.title || row.original_name || row.note_title || 'Transcript',
          language: row.language || '',
          status: row.status,
          snippet,
          updatedAt: row.updated_at,
        });
      }
    }
    return { documents: docList, transcripts: transcriptList };
  },

  async suggestions(userId, query) {
    const q = String(query.q ?? '').trim().slice(0, 100);
    const limit = Math.min(20, Math.max(1, Number(query.limit) || 10));
    return { suggestions: await searchRepository.suggestions(userId, { q, limit }) };
  },
};

export default searchService;
