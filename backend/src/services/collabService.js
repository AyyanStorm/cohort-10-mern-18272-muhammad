import * as Y from 'yjs';

import { db } from '../config/db.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import { getSocketServer } from '../sockets/emitter.js';
import noteService from './noteService.js';
import { assertResourceAccess } from './shareAccessService.js';

const rooms = new Map();
const MAX_ROOM_CLIENTS = 50;

function toB64(bytes) {
  return Buffer.from(bytes).toString('base64');
}

function fromB64(value) {
  if (!value || typeof value !== 'string') return new Uint8Array();
  return new Uint8Array(Buffer.from(value, 'base64'));
}

function snapshotDto(row) {
  return {
    id: row.id,
    noteId: row.note_id,
    label: row.label || '',
    title: row.title || '',
    createdBy: row.created_by,
    authorName: row.author_name || null,
    createdAt: row.created_at,
  };
}

function commentDto(row) {
  return {
    id: row.id,
    noteId: row.note_id,
    parentId: row.parent_id,
    body: row.body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    author: {
      id: row.user_id,
      name: row.author_name || 'MemoSpace user',
      email: row.author_email || null,
    },
    mentions: (row.mentions || []).map((m) => ({ id: m.mentioned_user_id, name: m.mentioned_name || null })),
  };
}

async function saveRoom(room) {
  const yState = toB64(Y.encodeStateAsUpdate(room.doc));
  await db('collab_documents')
    .insert({ note_id: room.noteId, y_state: yState })
    .onConflict('note_id')
    .merge({ y_state: yState, updated_at: new Date() });
}

function scheduleSave(room) {
  if (room.saveTimer) return;
  room.saveTimer = setTimeout(() => {
    room.saveTimer = null;
    saveRoom(room).catch((error) => logger.error({ event: 'collab.save_failed', noteId: room.noteId, err: error }, 'could not persist collab state'));
  }, 750);
}

async function getRoom(noteId) {
  const id = Number(noteId);
  if (rooms.has(id)) return rooms.get(id);
  const doc = new Y.Doc();
  const row = await db('collab_documents').where({ note_id: id }).first();
  if (row?.y_state) {
    try {
      Y.applyUpdate(doc, fromB64(row.y_state));
    } catch (error) {
      logger.warn({ event: 'collab.state_corrupt', noteId: id, err: error }, 'ignoring corrupt collab state');
    }
  }
  const room = { noteId: id, doc, clients: new Map(), saveTimer: null };
  rooms.set(id, room);
  return room;
}

function extractMentionEmails(body) {
  const matches = String(body || '').match(/@[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [];
  return [...new Set(matches.map((m) => m.slice(1).toLowerCase()))];
}

export const collabService = {
  async join(noteId, userId, socketId) {
    const access = await assertResourceAccess(userId, 'note', Number(noteId), 'viewer');
    const room = await getRoom(noteId);
    if (room.clients.size >= MAX_ROOM_CLIENTS && !room.clients.has(socketId)) {
      throw new AppError('This collaboration session is full', 429, 'COLLAB_ROOM_FULL');
    }
    room.clients.set(socketId, { userId, role: access.role });
    return {
      room,
      role: access.role,
      state: toB64(Y.encodeStateAsUpdate(room.doc)),
      clients: [...room.clients.values()].map((client) => ({ userId: client.userId, role: client.role })),
    };
  },

  leave(noteId, socketId) {
    const room = rooms.get(Number(noteId));
    if (!room) return;
    room.clients.delete(socketId);
  },

  async applyUpdate(noteId, userId, updateB64) {
    await assertResourceAccess(userId, 'note', Number(noteId), 'editor');
    const room = await getRoom(noteId);
    const update = fromB64(updateB64);
    if (!update.length) throw new AppError('Empty collaboration update', 400, 'COLLAB_UPDATE_INVALID');
    Y.applyUpdate(room.doc, update);
    scheduleSave(room);
    return { update: updateB64 };
  },

  async listPresence(noteId) {
    const room = rooms.get(Number(noteId));
    return room ? [...room.clients.entries()].map(([socketId, client]) => ({ socketId, ...client })) : [];
  },

  async listComments(userId, noteId) {
    await assertResourceAccess(userId, 'note', Number(noteId), 'viewer');
    const rows = await db('note_comments as c')
      .join('users as u', 'u.id', 'c.user_id')
      .where('c.note_id', Number(noteId))
      .whereNull('c.deleted_at')
      .orderBy('c.created_at', 'asc')
      .select('c.*', 'u.name as author_name', 'u.email as author_email');
    const mentions = await db('note_comment_mentions as m')
      .join('users as u', 'u.id', 'm.mentioned_user_id')
      .whereIn('m.comment_id', rows.map((row) => row.id))
      .select('m.comment_id', 'm.mentioned_user_id', 'u.name as mentioned_name');
    const byComment = new Map();
    for (const mention of mentions) {
      const list = byComment.get(mention.comment_id) || [];
      list.push(mention);
      byComment.set(mention.comment_id, list);
    }
    const comments = rows.map((row) => commentDto({ ...row, mentions: byComment.get(row.id) || [] }));
    const threads = comments.filter((c) => !c.parentId).map((root) => ({
      ...root,
      replies: comments.filter((c) => c.parentId === root.id),
    }));
    return { comments: threads, total: comments.length };
  },

  async createComment(userId, noteId, { body, parentId = null }) {
    await assertResourceAccess(userId, 'note', Number(noteId), 'viewer');
    const cleanBody = String(body || '').trim().slice(0, 4000);
    if (!cleanBody) throw new AppError('Comment cannot be empty', 400, 'COMMENT_EMPTY');
    if (parentId) {
      const parent = await db('note_comments').where({ id: parentId, note_id: Number(noteId) }).whereNull('deleted_at').first();
      if (!parent) throw new AppError('Parent comment not found', 404, 'COMMENT_NOT_FOUND');
      if (parent.parent_id) throw new AppError('Replies can only be one level deep', 400, 'COMMENT_NESTING');
    }
    const [id] = await db('note_comments').insert({ note_id: Number(noteId), user_id: userId, parent_id: parentId, body: cleanBody });
    const emails = extractMentionEmails(cleanBody);
    const mentionIds = [];
    if (emails.length > 0) {
      const users = await db('users').whereIn(db.raw('LOWER(email)'), emails).select('id', 'email');
      for (const user of users) {
        if (Number(user.id) === Number(userId)) continue;
        const canAccess = await assertResourceAccess(user.id, 'note', Number(noteId), 'viewer').then(() => true).catch(() => false);
        if (!canAccess) continue;
        mentionIds.push(user.id);
        await db('note_comment_mentions').insert({ comment_id: id, mentioned_user_id: user.id }).onConflict(['comment_id', 'mentioned_user_id']).ignore();
      }
    }
    const io = getSocketServer();
    if (io) io.to(`collab:note:${noteId}`).emit('comment:created', { commentId: id, noteId: Number(noteId), parentId });
    const row = await db('note_comments as c')
      .join('users as u', 'u.id', 'c.user_id')
      .where('c.id', id)
      .select('c.*', 'u.name as author_name', 'u.email as author_email')
      .first();
    return { comment: { ...commentDto({ ...row, mentions: mentionIds.map((mid) => ({ mentioned_user_id: mid })) }), replies: [] } };
  },

  async deleteComment(userId, noteId, commentId) {
    const access = await assertResourceAccess(userId, 'note', Number(noteId), 'viewer');
    const comment = await db('note_comments').where({ id: commentId, note_id: Number(noteId) }).whereNull('deleted_at').first();
    if (!comment) throw new AppError('Comment not found', 404, 'COMMENT_NOT_FOUND');
    if (Number(comment.user_id) !== Number(userId) && !['owner', 'admin'].includes(access.role)) {
      throw new AppError('Only the author or note owner can delete this comment', 403, 'COMMENT_FORBIDDEN');
    }
    await db('note_comments').where({ id: commentId }).update({ deleted_at: new Date() });
    const io = getSocketServer();
    if (io) io.to(`collab:note:${noteId}`).emit('comment:deleted', { commentId, noteId: Number(noteId) });
    return { id: commentId, deleted: true };
  },

  async listSnapshots(userId, noteId) {
    await assertResourceAccess(userId, 'note', Number(noteId), 'viewer');
    const rows = await db('collab_snapshots as s')
      .leftJoin('users as u', 'u.id', 's.created_by')
      .where('s.note_id', Number(noteId))
      .orderBy('s.created_at', 'desc')
      .limit(50)
      .select('s.*', 'u.name as author_name');
    return { snapshots: rows.map(snapshotDto) };
  },

  async createSnapshot(userId, noteId, { label } = {}) {
    await assertResourceAccess(userId, 'note', Number(noteId), 'editor');
    const room = await getRoom(noteId);
    const note = await db('notes').where({ id: Number(noteId) }).whereNull('deleted_at').first();
    if (!note) throw new AppError('Note not found', 404, 'NOTE_NOT_FOUND');
    const [id] = await db('collab_snapshots').insert({
      note_id: Number(noteId),
      created_by: userId,
      label: String(label || '').trim().slice(0, 120) || null,
      title: note.title,
      content: note.content,
      y_state: toB64(Y.encodeStateAsUpdate(room.doc)),
    });
    await saveRoom(room);
    const row = await db('collab_snapshots as s')
      .leftJoin('users as u', 'u.id', 's.created_by')
      .where('s.id', id)
      .select('s.*', 'u.name as author_name')
      .first();
    return { snapshot: snapshotDto(row) };
  },

  async restoreSnapshot(userId, noteId, snapshotId) {
    await assertResourceAccess(userId, 'note', Number(noteId), 'editor');
    const snapshot = await db('collab_snapshots').where({ id: snapshotId, note_id: Number(noteId) }).first();
    if (!snapshot) throw new AppError('Snapshot not found', 404, 'COLLAB_SNAPSHOT_NOT_FOUND');
    const restored = await noteService.update(userId, Number(noteId), {
      title: snapshot.title || 'Untitled note',
      content: snapshot.content || '',
    });
    const room = await getRoom(noteId);
    const nextDoc = new Y.Doc();
    if (snapshot.y_state) Y.applyUpdate(nextDoc, fromB64(snapshot.y_state));
    room.doc = nextDoc;
    await saveRoom(room);
    const io = getSocketServer();
    if (io) {
      io.to(`collab:note:${Number(noteId)}`).emit('collab:reset', {
        noteId: Number(noteId),
        state: toB64(Y.encodeStateAsUpdate(room.doc)),
        title: restored.title,
        content: restored.content,
      });
    }
    return { restored };
  },

  async flushAll() {
    for (const room of rooms.values()) {
      if (room.saveTimer) {
        clearTimeout(room.saveTimer);
        room.saveTimer = null;
      }
      await saveRoom(room);
    }
  },

  // Test helper: drop in-memory collaborative docs and cancel debounce saves.
  // Without this, a save scheduled by one test can fire after the test database
  // rows were cleared and fail a foreign key (or write to a recycled note id).
  resetRooms() {
    for (const room of rooms.values()) {
      if (room.saveTimer) clearTimeout(room.saveTimer);
    }
    rooms.clear();
  },
};

export default collabService;
