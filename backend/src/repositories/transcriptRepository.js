import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

function parseSegments(value) {
  if (!value) return [];
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function toDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    noteId: row.note_id,
    attachmentId: row.attachment_id,
    title: row.title || '',
    language: row.language || 'en',
    provider: row.provider || null,
    status: row.status || 'ready',
    content: row.content || '',
    segments: parseSegments(row.segments_json),
    durationSeconds: row.duration_seconds ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const COLUMNS = ['id', 'note_id', 'attachment_id', 'title', 'language', 'provider', 'status', 'content', 'segments_json', 'duration_seconds', 'created_at', 'updated_at'];

export const transcriptRepository = {
  async listForUser(userId, { q, noteId } = {}) {
    const query = db('transcripts').select(COLUMNS).where({ user_id: userId });
    scopeWorkspace(query, 'transcripts');
    if (noteId) query.andWhere('note_id', noteId);
    if (q) query.andWhere((builder) => builder.where('content', 'like', `%${String(q).replace(/[%_]/g, '\\$&')}%`).orWhere('title', 'like', `%${String(q).replace(/[%_]/g, '\\$&')}%`));
    const rows = await query.orderBy('updated_at', 'desc').limit(100);
    return rows.map(toDto);
  },

  async findById(id, userId) {
    const query = db('transcripts').select(COLUMNS).where({ id, user_id: userId });
    scopeWorkspace(query, 'transcripts');
    return toDto(await query.first());
  },

  async findForAttachment(attachmentId, userId) {
    const query = db('transcripts').select(COLUMNS).where({ attachment_id: attachmentId, user_id: userId });
    scopeWorkspace(query, 'transcripts');
    return toDto(await query.first());
  },

  async create(data) {
    const [id] = await db('transcripts').insert({
      user_id: data.userId,
      workspace_id: currentWorkspaceId(),
      note_id: data.noteId ?? null,
      attachment_id: data.attachmentId ?? null,
      title: data.title ?? null,
      language: data.language || 'en',
      provider: data.provider ?? null,
      status: data.status || 'ready',
      content: data.content ?? '',
      segments_json: JSON.stringify(data.segments ?? []),
      duration_seconds: data.durationSeconds ?? null,
    });
    return this.findById(id, data.userId);
  },

  async update(id, userId, patch) {
    const changes = {};
    if (patch.title !== undefined) changes.title = patch.title ?? null;
    if (patch.language !== undefined) changes.language = patch.language || 'en';
    if (patch.provider !== undefined) changes.provider = patch.provider ?? null;
    if (patch.status !== undefined) changes.status = patch.status;
    if (patch.content !== undefined) changes.content = patch.content ?? '';
    if (patch.segments !== undefined) changes.segments_json = JSON.stringify(patch.segments ?? []);
    if (patch.durationSeconds !== undefined) changes.duration_seconds = patch.durationSeconds ?? null;
    changes.updated_at = db.fn.now();
    const query = db('transcripts').where({ id, user_id: userId });
    scopeWorkspace(query, 'transcripts');
    await query.update(changes);
    return this.findById(id, userId);
  },

  async remove(id, userId) {
    const query = db('transcripts').where({ id, user_id: userId });
    scopeWorkspace(query, 'transcripts');
    return query.del();
  },
};

export default transcriptRepository;
