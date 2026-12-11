import { Server } from 'socket.io';

import env from '../config/env.js';
import { logger } from '../config/logger.js';
import tokenRepository from '../repositories/tokenRepository.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { setSocketServer } from './emitter.js';

export async function authenticateSocket(socket, next) {
  const raw =
    socket.handshake?.auth?.token ||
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
  } catch (error) {
    return next(error);
  }

  const userId = Number(payload.sub);
  socket.data.user = { id: userId, email: payload.email };
  socket.join(`user:${userId}`);
  return next();
}

export function initSockets(httpServer) {
  const io = new Server(httpServer, {
    cors: { origin: env.clientUrl, credentials: false },
  });

  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    const userId = socket.data.user?.id;
    logger.info({ event: 'socket.connected', userId, socketId: socket.id }, 'socket connected');

    socket.on('disconnect', () => {
      logger.info({ event: 'socket.disconnected', userId, socketId: socket.id }, 'socket disconnected');
    });
  });

  setSocketServer(io);
  return io;
}

export default initSockets;
