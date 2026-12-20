import { AsyncLocalStorage } from 'node:async_hooks';

const storage = new AsyncLocalStorage();

export function runWithWorkspace(workspaceId, fn) {
  return storage.run({ workspaceId }, fn);
}

export function currentWorkspaceId() {
  return storage.getStore()?.workspaceId ?? null;
}
