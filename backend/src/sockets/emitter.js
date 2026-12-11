let socketServer = null;

export function setSocketServer(io) {
  socketServer = io;
}

export function getSocketServer() {
  return socketServer;
}

export function emitToUser(userId, event, payload) {
  if (!socketServer) return;
  socketServer.to(`user:${userId}`).emit(event, payload);
}

export default { setSocketServer, getSocketServer, emitToUser };
