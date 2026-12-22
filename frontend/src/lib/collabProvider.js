import * as Y from 'yjs';
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate } from 'y-protocols/awareness.js';

const COLORS = ['#E16A3A', '#75B798', '#DDAE61', '#8AB4F8', '#C58AF9', '#E17A78', '#66C2C2'];

function toBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function fromBase64(value) {
  if (!value) return new Uint8Array();
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function createSocketCollabProvider(doc, socket, noteId, user = {}) {
  const awareness = new Awareness(doc);
  const listeners = new Map();
  const color = COLORS[Number(user.id || 0) % COLORS.length];
  const id = Number(noteId);
  let destroyed = false;

  const provider = {
    doc,
    awareness,
    socket,
    noteId: id,
    role: null,
    synced: false,
    on(event, handler) {
      const list = listeners.get(event) || [];
      list.push(handler);
      listeners.set(event, list);
      return () => provider.off(event, handler);
    },
    off(event, handler) {
      const list = listeners.get(event) || [];
      listeners.set(event, list.filter((fn) => fn !== handler));
    },
    emit(event, payload) {
      for (const handler of listeners.get(event) || []) handler(payload);
    },
  };

  awareness.setLocalStateField('user', {
    id: user.id || null,
    name: user.name || 'MemoSpace user',
    color,
  });

  const handleSync = (payload = {}) => {
    if (Number(payload.noteId) !== id || destroyed) return;
    try {
      if (payload.state) Y.applyUpdate(doc, fromBase64(payload.state), provider);
      provider.role = payload.role || null;
      provider.synced = true;
      socket.emit('collab:awareness', {
        noteId: id,
        update: toBase64(encodeAwarenessUpdate(awareness, [doc.clientID])),
      });
      provider.emit('synced', { role: provider.role });
    } catch {
      provider.emit('error', 'Could not join the live session');
    }
  };

  const handleUpdate = (payload = {}) => {
    if (Number(payload.noteId) !== id || !payload.update || destroyed) return;
    try {
      Y.applyUpdate(doc, fromBase64(payload.update), provider);
    } catch {
      // ignore malformed remote update
    }
  };

  const handleAwareness = (payload = {}) => {
    if (Number(payload.noteId) !== id || !payload.update || destroyed) return;
    try {
      applyAwarenessUpdate(awareness, fromBase64(payload.update), provider);
    } catch {
      // ignore malformed awareness
    }
  };

  const handleError = (payload = {}) => {
    if (Number(payload.noteId) === id) provider.emit('error', payload.message || 'Live session unavailable');
  };

  const onDocUpdate = (update, origin) => {
    if (origin === provider || destroyed) return;
    socket.emit('collab:update', { noteId: id, update: toBase64(update) });
  };

  const onAwarenessUpdate = ({ added, updated, removed }, origin) => {
    if (origin === provider || destroyed) return;
    const changed = [...added, ...updated, ...removed];
    if (changed.length === 0) return;
    socket.emit('collab:awareness', {
      noteId: id,
      update: toBase64(encodeAwarenessUpdate(awareness, changed)),
    });
  };

  socket.on('collab:sync', handleSync);
  socket.on('collab:update', handleUpdate);
  socket.on('collab:awareness', handleAwareness);
  socket.on('collab:error', handleError);
  doc.on('update', onDocUpdate);
  awareness.on('update', onAwarenessUpdate);

  if (socket.connected) socket.emit('collab:join', { noteId: id });
  else socket.once('connect', () => socket.emit('collab:join', { noteId: id }));

  provider.destroy = () => {
    if (destroyed) return;
    destroyed = true;
    socket.emit('collab:leave', { noteId: id });
    socket.off('collab:sync', handleSync);
    socket.off('collab:update', handleUpdate);
    socket.off('collab:awareness', handleAwareness);
    socket.off('collab:error', handleError);
    doc.off('update', onDocUpdate);
    awareness.off('update', onAwarenessUpdate);
    awareness.destroy();
    listeners.clear();
  };

  return provider;
}

export default createSocketCollabProvider;
