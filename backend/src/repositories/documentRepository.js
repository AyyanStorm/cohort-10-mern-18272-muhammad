import { db } from '../config/db.js';
import { assertWithinStorageQuota } from '../services/storageQuotaService.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const ATTACHMENT_COLUMNS = ['id', 'note_id', 'user_id', 'file_path', 'mime_type', 'size_bytes', 'original_name', 'file_category', 'created_at'];

export function attachmentDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    noteId: row.note_id,
    url: `/api/attachments/${row.id}`,
    mimeType: row.mime_type,
    sizeBytes: row.size_bytes,
    category: row.file_category || 'image',
    name: row.original_name || null,
    createdAt: row.created_at,
  };
}

export const documentRepository = {
  async findAttachment(id, userId) {
    return db('note_attachments').select(ATTACHMENT_COLUMNS).where({ id, user_id: userId }).first();
  },

  async listAllForUser(userId, { category, search, noteId } = {}) {
    const query = db('note_attachments')
      .leftJoin('notes', 'notes.id', 'note_attachments.note_id')
      .select([...ATTACHMENT_COLUMNS.map((col) => `note_attachments.${col}`), 'notes.title as note_title', 'notes.workspace_id as note_workspace_id'])
      .where('note_attachments.user_id', userId)
      .whereNull('notes.deleted_at');
    if (category) query.andWhere('note_attachments.file_category', category);
    if (noteId) query.andWhere('note_attachments.note_id', noteId);
    if (search) query.andWhere('note_attachments.original_name', 'like', `%${String(search).replace(/[%_]/g, '\\$&')}%`);
    const rows = await query.orderBy('note_attachments.created_at', 'desc').orderBy('note_attachments.id', 'desc').limit(300);
    return rows.map((row) => ({ ...attachmentDto(row), noteTitle: row.note_title || null }));
  },

  async updateAttachmentFile(id, userId, patch) {
    const changes = {};
    if (patch.filePath !== undefined) changes.file_path = patch.filePath;
    if (patch.mimeType !== undefined) changes.mime_type = patch.mimeType;
    if (patch.sizeBytes !== undefined) changes.size_bytes = patch.sizeBytes;
    if (patch.originalName !== undefined) changes.original_name = patch.originalName;
    await db('note_attachments').where({ id, user_id: userId }).update(changes);
    return this.findAttachment(id, userId);
  },

  async listVersions(attachmentId, userId) {
    const query = db('file_versions')
      .select('id', 'attachment_id', 'file_path', 'original_name', 'mime_type', 'size_bytes', 'version_number', 'created_at')
      .where({ attachment_id: attachmentId, user_id: userId });
    scopeWorkspace(query, 'file_versions');
    const rows = await query.orderBy('version_number', 'desc').orderBy('id', 'desc');
    return rows.map((row) => ({
      id: row.id,
      attachmentId: row.attachment_id,
      name: row.original_name || null,
      mimeType: row.mime_type,
      sizeBytes: row.size_bytes,
      versionNumber: row.version_number,
      createdAt: row.created_at,
    }));
  },

  async findVersionRaw(attachmentId, versionId, userId) {
    const query = db('file_versions').where({ id: versionId, attachment_id: attachmentId, user_id: userId });
    scopeWorkspace(query, 'file_versions');
    return query.first();
  },

  async createVersion({ attachmentId, userId, filePath, originalName, mimeType, sizeBytes }) {
    await assertWithinStorageQuota(userId, sizeBytes);
    const query = db('file_versions').where({ attachment_id: attachmentId, user_id: userId });
    scopeWorkspace(query, 'file_versions');
    const countRow = await query.max({ max: 'version_number' }).first();
    const versionNumber = Number(countRow?.max ?? 0) + 1;
    const [id] = await db('file_versions').insert({
      attachment_id: attachmentId,
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      file_path: filePath,
      original_name: originalName,
      mime_type: mimeType,
      size_bytes: sizeBytes,
      version_number: versionNumber,
    });
    return { id, versionNumber };
  },

  async deleteVersion(versionId, attachmentId, userId) {
    const query = db('file_versions').where({ id: versionId, attachment_id: attachmentId, user_id: userId });
    scopeWorkspace(query, 'file_versions');
    return query.del();
  },

  async listAnnotations(attachmentId, userId) {
    const query = db('file_annotations')
      .select('id', 'attachment_id', 'page', 'type', 'data_json', 'color', 'comment', 'created_at', 'updated_at')
      .where({ attachment_id: attachmentId, user_id: userId });
    scopeWorkspace(query, 'file_annotations');
    const rows = await query.orderBy('page', 'asc').orderBy('id', 'asc');
    return rows.map((row) => ({
      id: row.id,
      attachmentId: row.attachment_id,
      page: row.page,
      type: row.type,
      data: row.data_json ? JSON.parse(row.data_json) : null,
      color: row.color || null,
      comment: row.comment || '',
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  },

  async createAnnotation({ attachmentId, userId, page, type, data, color, comment }) {
    const [id] = await db('file_annotations').insert({
      attachment_id: attachmentId,
      user_id: userId,
      workspace_id: currentWorkspaceId(),
      page,
      type,
      data_json: data ? JSON.stringify(data) : null,
      color: color || null,
      comment: comment || null,
    });
    const rows = await this.listAnnotations(attachmentId, userId);
    return rows.find((row) => row.id === id);
  },

  async updateAnnotation(annotationId, attachmentId, userId, patch) {
    const changes = {};
    if (patch.page !== undefined) changes.page = patch.page;
    if (patch.type !== undefined) changes.type = patch.type;
    if (patch.data !== undefined) changes.data_json = patch.data ? JSON.stringify(patch.data) : null;
    if (patch.color !== undefined) changes.color = patch.color || null;
    if (patch.comment !== undefined) changes.comment = patch.comment || null;
    changes.updated_at = db.fn.now();
    const query = db('file_annotations').where({ id: annotationId, attachment_id: attachmentId, user_id: userId });
    scopeWorkspace(query, 'file_annotations');
    const updated = await query.update(changes);
    if (!updated) return null;
    const rows = await this.listAnnotations(attachmentId, userId);
    return rows.find((row) => row.id === annotationId) || null;
  },

  async deleteAnnotation(annotationId, attachmentId, userId) {
    const query = db('file_annotations').where({ id: annotationId, attachment_id: attachmentId, user_id: userId });
    scopeWorkspace(query, 'file_annotations');
    return query.del();
  },

  async getText(attachmentId, userId) {
    const query = db('attachment_texts')
      .select('id', 'attachment_id', 'content', 'source', 'page_count', 'char_count', 'updated_at')
      .where({ attachment_id: attachmentId, user_id: userId });
    scopeWorkspace(query, 'attachment_texts');
    const row = await query.first();
    if (!row) return null;
    return { id: row.id, attachmentId: row.attachment_id, content: row.content, source: row.source, pageCount: row.page_count, charCount: row.char_count, updatedAt: row.updated_at };
  },

  async upsertText({ attachmentId, userId, content, source, pageCount }) {
    const existingQuery = db('attachment_texts').where({ attachment_id: attachmentId, user_id: userId });
    scopeWorkspace(existingQuery, 'attachment_texts');
    const existing = await existingQuery.first();
    const charCount = content.length;
    if (existing) {
      await db('attachment_texts').where({ id: existing.id }).update({ content, source, page_count: pageCount ?? null, char_count: charCount, updated_at: db.fn.now() });
    } else {
      await db('attachment_texts').insert({
        attachment_id: attachmentId,
        user_id: userId,
        workspace_id: currentWorkspaceId(),
        content,
        source,
        page_count: pageCount ?? null,
        char_count: charCount,
      });
    }
    return this.getText(attachmentId, userId);
  },
};

export default documentRepository;
