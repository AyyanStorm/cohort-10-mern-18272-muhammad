let socketServer = null;
let webhookServicePromise = null;
let automationServicePromise = null;
const AUTOMATION_EVENT_MAP = {
  'note:created': 'note.created',
  'note:updated': 'note.updated',
  'task:created': 'task.created',
  'task:updated': 'task.updated',
};

function dispatchAutomationEvent(userId, event, payload) {
  const mapped = AUTOMATION_EVENT_MAP[event];
  if (!mapped || !userId) return;
  if (!automationServicePromise) {
    automationServicePromise = import('../services/automationService.js')
      .then((module) => module.default)
      .catch(() => null);
  }
  automationServicePromise
    .then((service) => service?.runForEvent(userId, mapped, payload))
    .catch(() => null);
}
const WEBHOOK_EVENT_MAP = {
  'note:created': 'note.created',
  'note:updated': 'note.updated',
  'note:deleted': 'note.deleted',
  'task:created': 'task.created',
  'task:updated': 'task.updated',
  'task:deleted': 'task.deleted',
};

function dispatchWebhookEvent(userId, event, payload) {
  const mapped = WEBHOOK_EVENT_MAP[event];
  if (!mapped || !userId) return;
  if (!webhookServicePromise) {
    webhookServicePromise = import('../services/webhookService.js')
      .then((module) => module.default)
      .catch(() => null);
  }
  webhookServicePromise
    .then((service) => service?.dispatch(userId, mapped, payload))
    .catch(() => null);
}

export function setSocketServer(io) {
  socketServer = io;
}

export function getSocketServer() {
  return socketServer;
}

export function emitToUser(userId, event, payload) {
  dispatchWebhookEvent(userId, event, payload);
  dispatchAutomationEvent(userId, event, payload);
  if (!socketServer) return;
  socketServer.to(`user:${userId}`).emit(event, payload);
}

export default { setSocketServer, getSocketServer, emitToUser };
