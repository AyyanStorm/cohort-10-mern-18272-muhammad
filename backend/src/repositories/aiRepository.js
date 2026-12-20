import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

// Storage helpers for AI suggestions and the organisation tables they feed.
// Nothing here calls a model; it only reads/writes the columns added by the
// ai_foundations migration.

const AI_COLUMNS = [
  'id',
  'user_id',
  'workspace_id',
  'title',
  'content',
  'folder_id',
  'ai_status',
  'ai_title',
  'ai_folder_suggestion',
  'ai_summary',
  'ai_tags',
  'created_at',
  'updated_at',
];

export function parseTags(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value.filter((tag) => typeof tag === 'string');
  const raw = Buffer.isBuffer(value) ? value.toString('utf8') : value;
  if (typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((tag) => typeof tag === 'string') : [];
  } catch {
    return [];
  }
}

export function toAiSuggestions(note) {
  return {
    title: note.ai_title ?? '',
    tags: parseTags(note.ai_tags),
    folder: note.ai_folder_suggestion ?? '',
    status: note.ai_status ?? 'disabled',
  };
}

export const aiRepository = {
  // Intentionally unscoped by workspace: ownership and workspace access are
  // checked by callers (which must answer 403 for another user's note), and the
  // background AI job runs outside any request workspace context.
  async findNoteById(id) {
    return db('notes').select(AI_COLUMNS).where({ id }).first();
  },

  async findSuggestions(id) {
    return db('notes').select(AI_COLUMNS).where({ id }).first();
  },

  async isAiEnabledForUser(userId) {
    const row = await db('users').select('ai_suggestions_enabled').where({ id: userId }).first();
    return Boolean(row?.ai_suggestions_enabled);
  },

  // Today is the database's day, not the app server's: the cap should not
  // depend on the container clock or timezone.
  async countJobsTodayForUser(userId, type) {
    const [{ total }] = await db('jobs')
      .where({ type, user_id: userId })
      .whereRaw('created_at >= CURDATE()')
      .count({ total: 'id' });
    return Number(total);
  },

  async setUserAiEnabled(userId, enabled) {
    await db('users').where({ id: userId }).update({ ai_suggestions_enabled: enabled });
  },

  async setStatus(noteId, status) {
    await db('notes').where({ id: noteId }).update({ ai_status: status });
  },

  async setSuggestion(noteId, { title, tags, folder }) {
    await db('notes').where({ id: noteId }).update({
      ai_title: title ?? null,
      ai_tags: JSON.stringify(tags ?? []),
      ai_folder_suggestion: folder ? folder : null,
      ai_status: 'done',
    });
  },

  async clearSuggestion(noteId) {
    await db('notes').where({ id: noteId }).update({
      ai_title: null,
      ai_tags: null,
      ai_folder_suggestion: null,
      ai_summary: null,
      ai_status: 'disabled',
    });
  },

  async ensureTag(userId, name) {
    const workspaceId = currentWorkspaceId();
    await db.raw('INSERT IGNORE INTO tags (user_id, workspace_id, name) VALUES (?, ?, ?)', [
      userId,
      workspaceId,
      name,
    ]);
    const query = db('tags').select('id').where({ user_id: userId, name });
    scopeWorkspace(query, 'tags');
    const row = await query.first();
    return row?.id;
  },

  async attachTag(noteId, tagId) {
    if (!tagId) return;
    await db.raw('INSERT IGNORE INTO note_tags (note_id, tag_id) VALUES (?, ?)', [noteId, tagId]);
  },

  async ensureFolder(userId, name) {
    const workspaceId = currentWorkspaceId();
    await db.raw('INSERT IGNORE INTO folders (user_id, workspace_id, name) VALUES (?, ?, ?)', [
      userId,
      workspaceId,
      name,
    ]);
    const query = db('folders').select('id').where({ user_id: userId, name });
    scopeWorkspace(query, 'folders');
    const row = await query.first();
    return row?.id;
  },

  async setFolder(noteId, folderId) {
    if (!folderId) return;
    await db('notes').where({ id: noteId }).update({ folder_id: folderId });
  },

  async listTags(noteId) {
    const rows = await db('note_tags')
      .join('tags', 'tags.id', 'note_tags.tag_id')
      .select('tags.id', 'tags.name')
      .where('note_tags.note_id', noteId)
      .orderBy('tags.name', 'asc');
    return rows;
  },
};

export default aiRepository;
