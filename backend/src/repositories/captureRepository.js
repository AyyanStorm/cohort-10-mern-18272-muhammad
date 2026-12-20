import { db } from '../config/db.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import { scopeWorkspace } from '../utils/workspaceScope.js';

const TOKEN_COLUMNS = ['id', 'user_id', 'workspace_id', 'name', 'token_prefix', 'scopes', 'last_used_at', 'revoked_at', 'created_at'];
const CLIP_COLUMNS = ['id', 'user_id', 'note_id', 'inbox_item_id', 'type', 'title', 'url', 'excerpt', 'content_html', 'metadata_json', 'highlights_json', 'bookmarked', 'source', 'created_at', 'updated_at'];

function parseJson(value, fallback) {
  if (!value) return fallback;
  try {
    return typeof value === 'string' ? JSON.parse(value) : value;
  } catch {
    return fallback;
  }
}

function tokenDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    tokenPrefix: row.token_prefix,
    scopes: String(row.scopes || 'capture').split(',').map((scope) => scope.trim()).filter(Boolean),
    lastUsedAt: row.last_used_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

function clipDto(row) {
  if (!row) return null;
  return {
    id: row.id,
    noteId: row.note_id ?? null,
    inboxItemId: row.inbox_item_id ?? null,
    type: row.type,
    title: row.title || '',
    url: row.url || '',
    excerpt: row.excerpt || '',
    contentHtml: row.content_html || '',
    metadata: parseJson(row.metadata_json, {}),
    highlights: parseJson(row.highlights_json, []),
    bookmarked: Boolean(row.bookmarked),
    source: row.source || 'extension',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const captureRepository = {
  async createToken({ userId, workspaceId, name, tokenHash, tokenPrefix, scopes }) {
    const [id] = await db('capture_tokens').insert({
      user_id: userId,
      workspace_id: workspaceId ?? currentWorkspaceId(),
      name,
      token_hash: tokenHash,
      token_prefix: tokenPrefix,
      scopes: scopes || 'capture',
    });
    const row = await db('capture_tokens').select(TOKEN_COLUMNS).where({ id }).first();
    return tokenDto(row);
  },

  async listTokens(userId) {
    const query = db('capture_tokens').select(TOKEN_COLUMNS).where({ user_id: userId });
    scopeWorkspace(query, 'capture_tokens');
    const rows = await query.orderBy('created_at', 'desc').orderBy('id', 'desc');
    return rows.map(tokenDto);
  },

  async findTokenByHash(hash) {
    return db('capture_tokens').where({ token_hash: hash }).whereNull('revoked_at').first();
  },

  async touchToken(id) {
    await db('capture_tokens').where({ id }).update({ last_used_at: db.fn.now() });
  },

  async revokeToken(id, userId) {
    const query = db('capture_tokens').where({ id, user_id: userId }).whereNull('revoked_at');
    scopeWorkspace(query, 'capture_tokens');
    await query.update({ revoked_at: db.fn.now() });
  },

  async revokeAllTokens(userId) {
    const query = db('capture_tokens').where({ user_id: userId }).whereNull('revoked_at');
    scopeWorkspace(query, 'capture_tokens');
    await query.update({ revoked_at: db.fn.now() });
  },

  async createClip(data) {
    const [id] = await db('clips').insert({
      user_id: data.userId,
      workspace_id: currentWorkspaceId(),
      note_id: data.noteId ?? null,
      inbox_item_id: data.inboxItemId ?? null,
      type: data.type || 'page',
      title: String(data.title ?? '').slice(0, 255),
      url: data.url || null,
      excerpt: data.excerpt || null,
      content_html: data.contentHtml || null,
      metadata_json: JSON.stringify(data.metadata ?? {}),
      highlights_json: JSON.stringify(data.highlights ?? []),
      bookmarked: Boolean(data.bookmarked),
      source: data.source || 'extension',
    });
    return this.findClip(id, data.userId);
  },

  async findClip(id, userId) {
    const query = db('clips').select(CLIP_COLUMNS).where({ id, user_id: userId });
    scopeWorkspace(query, 'clips');
    return clipDto(await query.first());
  },

  async listClips(userId, { q, type, bookmarked } = {}) {
    const query = db('clips').select(CLIP_COLUMNS).where({ user_id: userId });
    scopeWorkspace(query, 'clips');
    if (type) query.andWhere('type', type);
    if (bookmarked === 'true' || bookmarked === true) query.andWhere('bookmarked', true);
    if (q) {
      const like = `%${String(q).replace(/[%_]/g, '\\$&')}%`;
      query.andWhere((builder) => builder.where('title', 'like', like).orWhere('url', 'like', like).orWhere('excerpt', 'like', like).orWhere('content_html', 'like', like));
    }
    const rows = await query.orderBy('created_at', 'desc').orderBy('id', 'desc').limit(200);
    return rows.map(clipDto);
  },

  async updateClip(id, userId, patch) {
    const changes = {};
    if (patch.title !== undefined) changes.title = String(patch.title ?? '').slice(0, 255);
    if (patch.bookmarked !== undefined) changes.bookmarked = Boolean(patch.bookmarked);
    if (patch.highlights !== undefined) changes.highlights_json = JSON.stringify(patch.highlights);
    if (patch.noteId !== undefined) changes.note_id = patch.noteId;
    if (patch.inboxItemId !== undefined) changes.inbox_item_id = patch.inboxItemId;
    changes.updated_at = db.fn.now();
    const query = db('clips').where({ id, user_id: userId });
    scopeWorkspace(query, 'clips');
    await query.update(changes);
    return this.findClip(id, userId);
  },

  async removeClip(id, userId) {
    const query = db('clips').where({ id, user_id: userId });
    scopeWorkspace(query, 'clips');
    return query.del();
  },
};

export default captureRepository;
