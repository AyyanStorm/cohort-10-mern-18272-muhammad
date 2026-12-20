import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

function toProperty(row) {
  return {
    id: row.id,
    key: row.property_key,
    value: row.property_value ?? '',
    type: row.property_type ?? 'text',
  };
}

function parseFilter(value) {
  if (!value) return {};
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function toCollection(row) {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    filter: parseFilter(row.filter_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const knowledgeRepository = {
  async getProperties(noteId, userId) {
    const query = db('note_properties').where({ note_id: noteId, user_id: userId });
    scopeWorkspace(query, 'note_properties');
    const rows = await query.orderBy('property_key', 'asc');
    return rows.map(toProperty);
  },

  async replaceProperties(noteId, userId, properties = []) {
    await db.transaction(async (trx) => {
      const deleteQuery = trx('note_properties').where({ note_id: noteId, user_id: userId });
      scopeWorkspace(deleteQuery, 'note_properties');
      await deleteQuery.del();
      for (const property of properties) {
        await trx('note_properties').insert({
          note_id: noteId,
          user_id: userId,
          workspace_id: currentWorkspaceId(),
          property_key: property.key,
          property_value: property.value ?? '',
          property_type: property.type ?? 'text',
        });
      }
    });
    return this.getProperties(noteId, userId);
  },

  async listCollections(userId) {
    const query = db('knowledge_collections').where({ user_id: userId });
    scopeWorkspace(query, 'knowledge_collections');
    const rows = await query.orderBy('updated_at', 'desc').orderBy('id', 'desc');
    return rows.map(toCollection);
  },

  async findCollectionForUser(id, userId) {
    const query = db('knowledge_collections').where({ id, user_id: userId });
    scopeWorkspace(query, 'knowledge_collections');
    const row = await query.first();
    return row ? toCollection(row) : null;
  },

  async createCollection({ userId, name, description = '', filter = {} }) {
    const [id] = await db('knowledge_collections').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      name,
      description: description || null,
      filter_json: JSON.stringify(filter ?? {}),
    });
    return this.findCollectionForUser(id, userId);
  },

  async updateCollection(id, userId, patch) {
    const data = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.description !== undefined) data.description = patch.description || null;
    if (patch.filter !== undefined) data.filter_json = JSON.stringify(patch.filter ?? {});
    if (Object.keys(data).length === 0) return this.findCollectionForUser(id, userId);
    data.updated_at = db.fn.now();
    const query = db('knowledge_collections').where({ id, user_id: userId });
    scopeWorkspace(query, 'knowledge_collections');
    await query.update(data);
    return this.findCollectionForUser(id, userId);
  },

  async removeCollection(id, userId) {
    const query = db('knowledge_collections').where({ id, user_id: userId });
    scopeWorkspace(query, 'knowledge_collections');
    return query.del();
  },

  async collectionNotes(userId, filter = {}) {
    const query = db('notes')
      .select('notes.id', 'notes.title', 'notes.note_type', 'notes.note_date', 'notes.updated_at')
      .where({ 'notes.user_id': userId })
      .whereNull('notes.deleted_at');
    scopeWorkspace(query, 'notes');
    if (filter.note_type) query.andWhere('notes.note_type', filter.note_type);
    if (filter.folder_id) query.andWhere('notes.folder_id', filter.folder_id);
    if (filter.search) query.andWhere('notes.title', 'like', `%${filter.search}%`);
    const rows = await query.orderBy('notes.updated_at', 'desc').limit(100);
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      note_type: row.note_type ?? 'note',
      note_date: row.note_date ? String(row.note_date).slice(0, 10) : null,
      updated_at: row.updated_at,
    }));
  },

  async listNotesByType(userId, noteType) {
    const query = db('notes')
      .select('notes.id', 'notes.title', 'notes.note_type', 'notes.note_date', 'notes.created_at', 'notes.updated_at')
      .where({ 'notes.user_id': userId, 'notes.note_type': noteType })
      .whereNull('notes.deleted_at');
    scopeWorkspace(query, 'notes');
    const rows = await query.orderBy('notes.updated_at', 'desc').limit(100);
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      note_type: row.note_type,
      note_date: row.note_date ? String(row.note_date).slice(0, 10) : null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  },

  async findPeriodicNote(userId, noteType, noteDate) {
    const query = db('notes')
      .select('notes.id', 'notes.title', 'notes.note_type', 'notes.note_date')
      .where({ 'notes.user_id': userId, 'notes.note_type': noteType, 'notes.note_date': noteDate })
      .whereNull('notes.deleted_at');
    scopeWorkspace(query, 'notes');
    const row = await query.first();
    if (!row) return null;
    return {
      id: row.id,
      title: row.title,
      note_type: row.note_type,
      note_date: row.note_date ? String(row.note_date).slice(0, 10) : null,
    };
  },

  async noteIdsByTitles(userId, titles) {
    if (!titles.length) return [];
    const query = db('notes')
      .select('notes.id', 'notes.title')
      .where({ 'notes.user_id': userId })
      .whereIn('notes.title', titles)
      .whereNull('notes.deleted_at');
    scopeWorkspace(query, 'notes');
    return query;
  },

  async clearLinksFromNote(noteId, userId) {
    const query = db('note_links').where({ source_note_id: noteId, user_id: userId });
    scopeWorkspace(query, 'note_links');
    return query.del();
  },

  async insertLink({ userId, sourceNoteId, targetNoteId, context = null }) {
    await db('note_links').insert({
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      source_note_id: sourceNoteId,
      target_note_id: targetNoteId,
      target_type: 'note',
      target_id: targetNoteId,
      context,
    });
  },

  async outgoingLinks(noteId, userId) {
    const query = db('note_links')
      .join('notes', 'notes.id', 'note_links.target_note_id')
      .select('notes.id', 'notes.title', 'note_links.context')
      .where({ 'note_links.source_note_id': noteId, 'note_links.user_id': userId })
      .whereNull('notes.deleted_at');
    scopeWorkspace(query, 'note_links');
    return query.orderBy('notes.title', 'asc');
  },

  async backlinks(noteId, userId) {
    const query = db('note_links')
      .join('notes', 'notes.id', 'note_links.source_note_id')
      .select('notes.id', 'notes.title', 'note_links.context')
      .where({ 'note_links.target_note_id': noteId, 'note_links.user_id': userId, 'note_links.target_type': 'note' })
      .whereNull('notes.deleted_at');
    scopeWorkspace(query, 'note_links');
    return query.orderBy('notes.title', 'asc');
  },

  async relatedByTags(noteId, userId) {
    const tagRows = await db('note_tags').select('tag_id').where('note_id', noteId);
    const tagIds = tagRows.map((row) => row.tag_id);
    if (tagIds.length === 0) return [];
    const query = db('notes')
      .join('note_tags', 'note_tags.note_id', 'notes.id')
      .select('notes.id', 'notes.title')
      .select(db.raw('COUNT(DISTINCT note_tags.tag_id) AS shared_tags'))
      .where({ 'notes.user_id': userId })
      .where('notes.id', '!=', noteId)
      .whereIn('note_tags.tag_id', tagIds)
      .whereNull('notes.deleted_at')
      .groupBy('notes.id', 'notes.title')
      .orderBy('shared_tags', 'desc')
      .limit(5);
    scopeWorkspace(query, 'notes');
    const rows = await query;
    return rows.map((row) => ({ id: row.id, title: row.title, shared_tags: Number(row.shared_tags ?? 0) }));
  },
};

export default knowledgeRepository;
