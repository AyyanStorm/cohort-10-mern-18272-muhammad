import { currentWorkspaceId } from './workspaceContext.js';

export function scopeWorkspace(query, tableName, workspaceId = currentWorkspaceId()) {
  if (workspaceId !== null && workspaceId !== undefined) {
    query.where(`${tableName}.workspace_id`, workspaceId);
  }
  return query;
}

export function workspaceColumn(workspaceId = currentWorkspaceId()) {
  return workspaceId !== null && workspaceId !== undefined ? { workspace_id: workspaceId } : {};
}
