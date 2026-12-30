import { Server } from 'socket.io';

import env from '../config/env.js';
import { logger } from '../config/logger.js';
import collabService from '../services/collabService.js';
import sessionRepository from '../repositories/sessionRepository.js';
import tokenRepository from '../repositories/tokenRepository.js';
import userRepository from '../repositories/userRepository.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { setSocketServer } from './emitter.js';

function tokenFromCookie(header = '') {
  const entry = header
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith('token='));
  return entry ? decodeURIComponent(entry.slice('token='.length)) : '';
}

export async function authenticateSocket(socket, next) {
  const raw =
    socket.handshake?.auth?.token ||
    tokenFromCookie(socket.handshake?.headers?.cookie) ||
    (socket.handshake?.headers?.authorization || '').replace(/^Bearer /i, '');

  if (!raw) {
    return next(new Error('UNAUTHENTICATED'));
  }

  let payload;
  try {
    payload = verifyAccessToken(raw);
  } catch {
    return next(new Error('INVALID_TOKEN'));
  }

  try {
    if (await tokenRepository.isRevoked(payload.jti)) {
      return next(new Error('TOKEN_REVOKED'));
    }

    const userId = Number(payload.sub);
    const sid = payload.sid || payload.jti;
    if (!sid || !(await sessionRepository.isActive({ userId, jti: sid }))) {
      return next(new Error('TOKEN_REVOKED'));
    }

    const account = await userRepository.findAuthById(userId);
    if (!account || Number(account.token_version) !== Number(payload.ver ?? 0)) {
      return next(new Error('TOKEN_REVOKED'));
    }
  } catch (error) {
    return next(error);
  }

  const userId = Number(payload.sub);
  socket.data.user = { id: userId, email: payload.email };
  socket.join(`user:${userId}`);
  return next();
}

export function initSockets(httpServer) {
  // Mounted under /api so the auth cookie (Path=/api) is sent with the
  // handshake; the default /socket.io path would never carry it.
  const io = new Server(httpServer, {
    path: '/api/socket.io',
    cors: { origin: env.clientUrl, credentials: true },
  });

  io.use(authenticateSocket);

  const awarenessByNote = new Map();

  function roomName(noteId) {
    return `collab:note:${noteId}`;
  }

  async function leaveCollab(socket, noteId) {
    const id = Number(noteId);
    if (!socket.data.collabNotes?.has(id)) return;
    socket.data.collabNotes.delete(id);
    socket.leave(roomName(id));
    collabService.leave(id, socket.id);
    const map = awarenessByNote.get(id);
    if (map) {
      map.delete(socket.id);
      if (map.size === 0) awarenessByNote.delete(id);
    }
    const clients = await collabService.listPresence(id);
    io.to(roomName(id)).emit('collab:presence', { noteId: id, clients });
  }

  io.on('connection', (socket) => {
    const userId = socket.data.user?.id;
    socket.data.collabNotes = new Set();
    logger.info({ event: 'socket.connected', userId, socketId: socket.id }, 'socket connected');

    socket.on('collab:join', async (payload = {}, ack) => {
      const noteId = Number(payload.noteId);
      try {
        if (!Number.isInteger(noteId) || noteId <= 0) throw new Error('Invalid note id');
        const result = await collabService.join(noteId, userId, socket.id);
        socket.join(roomName(noteId));
        socket.data.collabNotes.add(noteId);
        socket.emit('collab:sync', { noteId, state: result.state, role: result.role });
        const existingAwareness = awarenessByNote.get(noteId);
        if (existingAwareness) {
          for (const update of existingAwareness.values()) socket.emit('collab:awareness', { noteId, update });
        }
        const clients = await collabService.listPresence(noteId);
        io.to(roomName(noteId)).emit('collab:presence', { noteId, clients });
        if (typeof ack === 'function') ack({ ok: true, role: result.role });
      } catch (error) {
        logger.warn({ event: 'collab.join_denied', userId, noteId, err: error.message }, 'collab join denied');
        socket.emit('collab:error', { noteId, code: error.code || 'COLLAB_JOIN_FAILED', message: error.message });
        if (typeof ack === 'function') ack({ ok: false, error: error.message });
      }
    });

    socket.on('collab:update', async (payload = {}) => {
      const noteId = Number(payload.noteId);
      if (!socket.data.collabNotes?.has(noteId)) return;
      try {
        await collabService.applyUpdate(noteId, userId, payload.update);
        socket.to(roomName(noteId)).emit('collab:update', { noteId, update: payload.update });
      } catch (error) {
        socket.emit('collab:error', { noteId, code: error.code || 'COLLAB_UPDATE_FAILED', message: error.message });
      }
    });

    socket.on('collab:awareness', (payload = {}) => {
      const noteId = Number(payload.noteId);
      if (!socket.data.collabNotes?.has(noteId) || typeof payload.update !== 'string') return;
      let map = awarenessByNote.get(noteId);
      if (!map) {
        map = new Map();
        awarenessByNote.set(noteId, map);
      }
      map.set(socket.id, payload.update);
      socket.to(roomName(noteId)).emit('collab:awareness', { noteId, update: payload.update });
    });

    socket.on('collab:leave', async (payload = {}) => {
      await leaveCollab(socket, payload.noteId);
    });

    socket.on('disconnect', async () => {
      logger.info({ event: 'socket.disconnected', userId, socketId: socket.id }, 'socket disconnected');
      for (const noteId of [...(socket.data.collabNotes || [])]) {
        await leaveCollab(socket, noteId);
      }
    });
  });

  setSocketServer(io);
  return io;
}

export default initSockets;
