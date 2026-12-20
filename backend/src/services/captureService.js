import crypto from 'node:crypto';

import { logger } from '../config/logger.js';
import captureRepository from '../repositories/captureRepository.js';
import { AppError } from '../utils/AppError.js';
import { currentWorkspaceId } from '../utils/workspaceContext.js';
import attachmentService from './attachmentService.js';
import inboxService from './inboxService.js';
import noteService from './noteService.js';
import { sanitizeNoteContent, sanitizeTitle } from '../utils/sanitize.js';

const MAX_ACTIVE_TOKENS = 20;

function hashToken(raw) {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function cleanText(value, max) {
  if (value === undefined || value === null) return '';
  return String(value).trim().slice(0, max);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildClipHtml(payload) {
  const parts = [];
  if (payload.url) {
    const safeUrl = escapeHtml(payload.url);
    parts.push(`<p><a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeUrl}</a></p>`);
  }
  if (payload.excerpt) parts.push(`<blockquote><p>${escapeHtml(payload.excerpt)}</p></blockquote>`);
  if (payload.content) parts.push(payload.content);
  else if (payload.text) {
    const lines = String(payload.text).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.length) parts.push(lines.map((line) => `<p>${escapeHtml(line)}</p>`).join(''));
  }
  return parts.join('') || '<p></p>';
}

export const captureService = {
  async listTokens(userId) {
    return { tokens: await captureRepository.listTokens(userId) };
  },

  async createToken(userId, payload) {
    const name = cleanText(payload.name, 80) || 'Browser extension';
    const existing = await captureRepository.listTokens(userId);
    if (existing.filter((token) => !token.revokedAt).length >= MAX_ACTIVE_TOKENS) {
      throw new AppError(`You can keep up to ${MAX_ACTIVE_TOKENS} active capture tokens`, 400, 'CAPTURE_TOKEN_LIMIT');
    }
    const raw = `ms_cap_${crypto.randomBytes(24).toString('hex')}`;
    const token = await captureRepository.createToken({
      userId,
      workspaceId: currentWorkspaceId(),
      name,
      tokenHash: hashToken(raw),
      tokenPrefix: raw.slice(0, 14),
      scopes: 'capture',
    });
    logger.info({ event: 'capture_token.created', userId, tokenId: token.id }, 'capture token created');
    return { token: { ...token, rawToken: raw }, rawToken: raw };
  },

  async revokeToken(userId, tokenId) {
    const tokens = await captureRepository.listTokens(userId);
    const found = tokens.find((token) => token.id === tokenId);
    if (!found) throw new AppError('Capture token not found', 404, 'CAPTURE_TOKEN_NOT_FOUND');
    await captureRepository.revokeToken(tokenId, userId);
    return { id: tokenId };
  },

  async authenticate(rawToken) {
    if (!rawToken || !rawToken.startsWith('ms_cap_')) return null;
    const record = await captureRepository.findTokenByHash(hashToken(rawToken));
    if (!record) return null;
    if (!String(record.scopes || '').split(',').map((scope) => scope.trim()).includes('capture')) return null;
    captureRepository.touchToken(record.id).catch(() => {});
    return { tokenId: record.id, userId: record.user_id, workspaceId: record.workspace_id ?? null };
  },

  async capture(userId, payload) {
    const destination = payload.destination === 'note' ? 'note' : 'inbox';
    const title = cleanText(payload.title, 250) || cleanText(payload.url, 250) || 'Web clip';
    const url = cleanText(payload.url, 2048);
    if (['page', 'article', 'url', 'youtube', 'bookmark'].includes(payload.type) && !/^https?:\/\//i.test(url)) {
      throw new AppError('A valid http(s) URL is required for this capture type', 400, 'CAPTURE_URL_REQUIRED');
    }
    const html = sanitizeNoteContent(buildClipHtml(payload));
    const excerpt = cleanText(payload.excerpt ?? payload.selection ?? '', 20000);
    let noteId = null;
    let inboxItemId = null;
    if (destination === 'note') {
      const note = await noteService.create(userId, { title: sanitizeTitle(title), content: html });
      noteId = note.id;
      const match = /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/s.exec(String(payload.image_data || ''));
      if (match) {
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length <= 5 * 1024 * 1024) {
          await attachmentService.add(userId, note.id, {
            mimetype: match[1],
            buffer,
            size: buffer.length,
            originalname: `clip-screenshot${match[1] === 'image/png' ? '.png' : match[1] === 'image/webp' ? '.webp' : '.jpg'}`,
          }).catch(() => {});
        }
      }
    } else {
      const item = await inboxService.create(userId, {
        type: url ? 'link' : 'note',
        title,
        content: [excerpt, cleanText(payload.text, 10000)].filter(Boolean).join('\n\n').slice(0, 10000),
        url: url || null,
      });
      inboxItemId = item?.id ?? null;
    }
    const clip = await captureRepository.createClip({
      userId,
      noteId,
      inboxItemId,
      type: payload.type || 'page',
      title,
      url,
      excerpt,
      contentHtml: html,
      metadata: payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {},
      highlights: Array.isArray(payload.highlights) ? payload.highlights.slice(0, 100) : [],
      source: payload.source || 'extension',
    });
    logger.info({ event: 'clip.captured', userId, clipId: clip.id, type: clip.type, destination }, 'web clip captured');
    return { clip, noteId, inboxItemId };
  },

  async listItems(userId, query = {}) {
    const items = await captureRepository.listClips(userId, {
      q: query.q ? cleanText(query.q, 120) : undefined,
      type: query.type || undefined,
      bookmarked: query.bookmarked,
    });
    return { items };
  },

  async updateItem(userId, clipId, payload) {
    const existing = await captureRepository.findClip(clipId, userId);
    if (!existing) throw new AppError('Clip not found', 404, 'CLIP_NOT_FOUND');
    const patch = {};
    if (payload.title !== undefined) patch.title = cleanText(payload.title, 250);
    if (payload.bookmarked !== undefined) patch.bookmarked = Boolean(payload.bookmarked);
    if (payload.highlights !== undefined) {
      if (!Array.isArray(payload.highlights)) throw new AppError('Highlights must be an array', 400, 'VALIDATION_ERROR');
      patch.highlights = payload.highlights.slice(0, 100).map((item) => cleanText(item, 2000)).filter(Boolean);
    }
    return { clip: await captureRepository.updateClip(clipId, userId, patch) };
  },

  async removeItem(userId, clipId) {
    const existing = await captureRepository.findClip(clipId, userId);
    if (!existing) throw new AppError('Clip not found', 404, 'CLIP_NOT_FOUND');
    await captureRepository.removeClip(clipId, userId);
    return { id: clipId };
  },
};

export default captureService;
