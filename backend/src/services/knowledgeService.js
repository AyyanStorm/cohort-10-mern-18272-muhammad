import { logger } from '../config/logger.js';
import knowledgeRepository from '../repositories/knowledgeRepository.js';
import noteRepository from '../repositories/noteRepository.js';
import projectRepository from '../repositories/projectRepository.js';
import taskRepository from '../repositories/taskRepository.js';
import { contentHash } from '../utils/contentHash.js';
import { sanitizeNoteContent, sanitizeTitle } from '../utils/sanitize.js';
import { AppError } from '../utils/AppError.js';

const PERIODS = ['daily', 'weekly', 'monthly'];
const PROPERTY_TYPES = ['text', 'number', 'date', 'checkbox', 'url'];
const PERIOD_TITLES = { daily: 'Daily note', weekly: 'Weekly note', monthly: 'Monthly note' };

function dateKey(value) {
  if (!value) return new Date().toISOString().slice(0, 10);
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) throw new AppError('Invalid date', 400, 'VALIDATION_ERROR');
  return date.toISOString().slice(0, 10);
}

function periodStart(period, key) {
  const date = new Date(`${key}T00:00:00Z`);
  if (period === 'weekly') {
    const weekday = (date.getUTCDay() + 6) % 7;
    date.setUTCDate(date.getUTCDate() - weekday);
  }
  if (period === 'monthly') date.setUTCDate(1);
  return date.toISOString().slice(0, 10);
}

function extractLinks(content = '') {
  const titles = new Set();
  const ids = new Set();
  const titlePattern = /\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g;
  let match;
  while ((match = titlePattern.exec(content))) {
    const title = match[1].trim();
    if (title) titles.add(title);
  }
  const anchorPattern = /href=["']\/notes\/(\d+)/g;
  while ((match = anchorPattern.exec(content))) {
    const id = Number(match[1]);
    if (Number.isInteger(id) && id > 0) ids.add(id);
  }
  return { titles: [...titles].slice(0, 100), ids: [...ids].slice(0, 100) };
}

async function ensureNote(userId, noteId) {
  const note = await noteRepository.findByIdForUser(noteId, userId);
  if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
  return note;
}

async function syncNoteLinks(userId, noteId) {
  const source = await noteRepository.findByIdForUser(noteId, userId);
  if (!source) return { links: [] };
  const { titles, ids } = extractLinks(source.content ?? '');
  const byTitle = titles.length ? await knowledgeRepository.noteIdsByTitles(userId, titles) : [];
  const titleMap = new Map(byTitle.map((row) => [row.title, row.id]));
  const targetIds = new Set();
  const contexts = new Map();
  for (const title of titles) {
    const id = titleMap.get(title);
    if (id && id !== noteId) {
      targetIds.add(id);
      contexts.set(id, `[[${title}]]`);
    }
  }
  for (const id of ids) {
    if (id !== noteId && !targetIds.has(id)) {
      const target = await noteRepository.findByIdForUser(id, userId);
      if (target) {
        targetIds.add(id);
        contexts.set(id, 'note link');
      }
    }
  }
  await knowledgeRepository.clearLinksFromNote(noteId, userId);
  for (const targetId of targetIds) {
    await knowledgeRepository.insertLink({
      userId,
      sourceNoteId: noteId,
      targetNoteId: targetId,
      context: contexts.get(targetId) ?? null,
    });
  }
  return { links: [...targetIds] };
}

export const knowledgeService = {
  syncNoteLinks,

  async links(userId, noteId) {
    await ensureNote(userId, noteId);
    const [outgoing, backlinks, related] = await Promise.all([
      knowledgeRepository.outgoingLinks(noteId, userId),
      knowledgeRepository.backlinks(noteId, userId),
      knowledgeRepository.relatedByTags(noteId, userId),
    ]);
    const entityLinks = await knowledgeRepository.entityLinks(noteId, userId);
    return { outgoing, backlinks, related, entityLinks };
  },

  async syncLinks(userId, noteId) {
    await ensureNote(userId, noteId);
    return syncNoteLinks(userId, noteId);
  },

  async periodic(userId, payload) {
    const period = payload.period;
    if (!PERIODS.includes(period)) throw new AppError('period must be daily, weekly or monthly', 400, 'VALIDATION_ERROR');
    const key = periodStart(period, dateKey(payload.date));
    const existing = await knowledgeRepository.findPeriodicNote(userId, period, key);
    if (existing) return { note: existing, created: false };
    const title = `${PERIOD_TITLES[period]} — ${key}`;
    const content = `<p></p>`;
    const note = await noteRepository.create({
      userId,
      title,
      content,
      contentHash: contentHash(title, content),
      noteType: period,
      noteDate: key,
    });
    logger.info({ event: 'knowledge.periodic.created', userId, noteId: note.id, period }, 'periodic note created');
    return { note, created: true };
  },

  async listWiki(userId) {
    return { notes: await knowledgeRepository.listNotesByType(userId, 'wiki') };
  },

  async createWiki(userId, payload) {
    const title = sanitizeTitle(payload.title ?? '');
    const content = sanitizeNoteContent(payload.content ?? '');
    if (!title && !content.trim()) throw new AppError('A wiki page needs a title or content', 400, 'VALIDATION_ERROR');
    const note = await noteRepository.create({
      userId,
      title: title || 'Untitled wiki page',
      content,
      contentHash: contentHash(title || 'Untitled wiki page', content),
      noteType: 'wiki',
    });
    await syncNoteLinks(userId, note.id).catch(() => {});
    return { note };
  },


  async graph(userId, filters = {}) {
    return knowledgeRepository.graphData(userId, {
      note_type: filters.type || filters.note_type || null,
      folder_id: filters.folder_id ? Number(filters.folder_id) : null,
      tag_id: filters.tag_id ? Number(filters.tag_id) : null,
    });
  },

  async linkEntity(userId, noteId, payload) {
    await ensureNote(userId, noteId);
    const targetType = payload.target_type;
    const targetId = Number(payload.target_id);
    if (!['project', 'task'].includes(targetType)) throw new AppError('target_type must be project or task', 400, 'VALIDATION_ERROR');
    if (!Number.isInteger(targetId) || targetId <= 0) throw new AppError('target_id is required', 400, 'VALIDATION_ERROR');
    if (targetType === 'project') {
      const project = await projectRepository.findByIdForUser(targetId, userId);
      if (!project) throw new AppError('Project not found', 404, 'PROJECT_NOT_FOUND');
    } else {
      const task = await taskRepository.findByIdForUser(targetId, userId);
      if (!task) throw new AppError('Task not found', 404, 'TASK_NOT_FOUND');
    }
    const link = await knowledgeRepository.addEntityLink({ userId, noteId, targetType, targetId });
    return { link };
  },

  async unlinkEntity(userId, noteId, linkId) {
    await ensureNote(userId, noteId);
    const removed = await knowledgeRepository.removeEntityLink(linkId, noteId, userId);
    if (!removed) throw new AppError('Link not found', 404, 'LINK_NOT_FOUND');
    return { id: Number(linkId) };
  },

  async properties(userId, noteId) {
    await ensureNote(userId, noteId);
    return { properties: await knowledgeRepository.getProperties(noteId, userId) };
  },

  async setProperties(userId, noteId, payload) {
    await ensureNote(userId, noteId);
    const properties = Array.isArray(payload.properties) ? payload.properties : [];
    const seen = new Set();
    const cleaned = [];
    for (const item of properties) {
      const key = String(item.key ?? '').trim().slice(0, 80);
      if (!key) throw new AppError('Property key is required', 400, 'VALIDATION_ERROR');
      if (seen.has(key.toLowerCase())) throw new AppError('Property keys must be unique', 400, 'VALIDATION_ERROR');
      seen.add(key.toLowerCase());
      const type = item.type ?? 'text';
      if (!PROPERTY_TYPES.includes(type)) throw new AppError('Unsupported property type', 400, 'VALIDATION_ERROR');
      cleaned.push({ key, value: String(item.value ?? '').slice(0, 5000), type });
    }
    if (cleaned.length > 50) throw new AppError('A note can have up to 50 properties', 400, 'PROPERTY_LIMIT');
    return { properties: await knowledgeRepository.replaceProperties(noteId, userId, cleaned) };
  },

  async listCollections(userId) {
    return { collections: await knowledgeRepository.listCollections(userId) };
  },

  async createCollection(userId, payload) {
    const name = String(payload.name ?? '').trim().slice(0, 100);
    if (!name) throw new AppError('Collection name is required', 400, 'VALIDATION_ERROR');
    const collection = await knowledgeRepository.createCollection({
      userId,
      name,
      description: String(payload.description ?? '').trim().slice(0, 255),
      filter: payload.filter && typeof payload.filter === 'object' ? payload.filter : {},
    });
    return { collection };
  },

  async updateCollection(userId, collectionId, payload) {
    const existing = await knowledgeRepository.findCollectionForUser(collectionId, userId);
    if (!existing) throw new AppError('Collection not found', 404, 'COLLECTION_NOT_FOUND');
    const patch = {};
    if (payload.name !== undefined) {
      const name = String(payload.name).trim().slice(0, 100);
      if (!name) throw new AppError('Collection name is required', 400, 'VALIDATION_ERROR');
      patch.name = name;
    }
    if (payload.description !== undefined) patch.description = String(payload.description ?? '').trim().slice(0, 255);
    if (payload.filter !== undefined) patch.filter = payload.filter && typeof payload.filter === 'object' ? payload.filter : {};
    const collection = await knowledgeRepository.updateCollection(collectionId, userId, patch);
    return { collection };
  },

  async removeCollection(userId, collectionId) {
    const existing = await knowledgeRepository.findCollectionForUser(collectionId, userId);
    if (!existing) throw new AppError('Collection not found', 404, 'COLLECTION_NOT_FOUND');
    await knowledgeRepository.removeCollection(collectionId, userId);
    return { id: collectionId };
  },

  async collectionNotes(userId, collectionId) {
    const collection = await knowledgeRepository.findCollectionForUser(collectionId, userId);
    if (!collection) throw new AppError('Collection not found', 404, 'COLLECTION_NOT_FOUND');
    const notes = await knowledgeRepository.collectionNotes(userId, collection.filter ?? {});
    return { collection, notes };
  },
};

export default knowledgeService;
