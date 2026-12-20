import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import apiClient from '../api/client.js';
import {
  createWorkspace as createWorkspaceRequest,
  deleteWorkspace as deleteWorkspaceRequest,
  listWorkspaces,
  updateWorkspace as updateWorkspaceRequest,
} from '../api/workspaces.js';
import { useAuth } from './AuthContext.jsx';

const WorkspaceContext = createContext(null);
const STORAGE_KEY = 'memospace.workspaceId';

function readStoredId() {
  try {
    const value = Number(window.localStorage.getItem(STORAGE_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function applyHeader(workspaceId) {
  if (workspaceId) {
    apiClient.defaults.headers.common['X-Workspace-Id'] = String(workspaceId);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(workspaceId));
    } catch {
      // Storage can be unavailable in private mode; the header still works.
    }
  } else {
    delete apiClient.defaults.headers.common['X-Workspace-Id'];
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage failures.
    }
  }
}

export function WorkspaceProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id ?? null;
  const [workspaces, setWorkspaces] = useState([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    if (authLoading) return undefined;

    if (!userId) {
      applyHeader(null);
      Promise.resolve().then(() => {
        if (!active) return;
        setWorkspaces([]);
        setActiveWorkspaceId(null);
        setReady(false);
        setError('');
      });
      return () => {
        active = false;
      };
    }

    async function load() {
      setReady(false);
      try {
        const data = await listWorkspaces();
        if (!active) return;
        const list = data?.workspaces ?? [];
        setWorkspaces(list);
        const stored = readStoredId();
        const chosen =
          list.find((workspace) => workspace.id === stored) ||
          list.find((workspace) => workspace.id === data?.defaultWorkspaceId) ||
          list.find((workspace) => workspace.isDefault) ||
          list[0] ||
          null;
        applyHeader(chosen?.id ?? null);
        setActiveWorkspaceId(chosen?.id ?? null);
        setError('');
      } catch (loadError) {
        if (!active) return;
        setError(loadError?.response?.data?.error?.message || 'Could not load workspaces');
      } finally {
        if (active) setReady(true);
      }
    }
    load();

    return () => {
      active = false;
    };
  }, [userId, authLoading]);

  const switchWorkspace = useCallback(
    (id) => {
      if (!workspaces.some((workspace) => workspace.id === id)) return false;
      applyHeader(id);
      setActiveWorkspaceId(id);
      return true;
    },
    [workspaces],
  );

  const refresh = useCallback(async () => {
    const data = await listWorkspaces();
    const list = data?.workspaces ?? [];
    setWorkspaces(list);
    return { ...data, workspaces: list };
  }, []);

  const createWorkspace = useCallback(async (payload) => {
    const workspace = await createWorkspaceRequest(payload);
    const data = await listWorkspaces();
    const list = data?.workspaces ?? [];
    setWorkspaces(list);
    if (workspace?.id) {
      applyHeader(workspace.id);
      setActiveWorkspaceId(workspace.id);
    }
    return workspace;
  }, []);

  const updateWorkspace = useCallback(async (id, payload) => {
    const workspace = await updateWorkspaceRequest(id, payload);
    setWorkspaces((current) =>
      current.map((item) => (item.id === id ? { ...item, ...workspace } : item)),
    );
    return workspace;
  }, []);

  const deleteWorkspace = useCallback(
    async (id) => {
      await deleteWorkspaceRequest(id);
      if (activeWorkspaceId === id) {
        // The deleted id must not stay on the wire: the next request would be
        // rejected by workspace resolution before it can list the remaining
        // workspaces. Clearing the header lets the API fall back to the default.
        applyHeader(null);
        setActiveWorkspaceId(null);
      }
      const data = await listWorkspaces();
      const list = data?.workspaces ?? [];
      setWorkspaces(list);
      if (activeWorkspaceId === id) {
        const fallback =
          list.find((workspace) => workspace.id === data?.defaultWorkspaceId) ||
          list.find((workspace) => workspace.isDefault) ||
          list[0] ||
          null;
        applyHeader(fallback?.id ?? null);
        setActiveWorkspaceId(fallback?.id ?? null);
      }
      return list;
    },
    [activeWorkspaceId],
  );

  const activeWorkspace = useMemo(
    () => workspaces.find((workspace) => workspace.id === activeWorkspaceId) || null,
    [workspaces, activeWorkspaceId],
  );

  const value = useMemo(
    () => ({
      workspaces,
      activeWorkspace,
      activeWorkspaceId,
      ready,
      error,
      switchWorkspace,
      refresh,
      createWorkspace,
      updateWorkspace,
      deleteWorkspace,
    }),
    [
      workspaces,
      activeWorkspace,
      activeWorkspaceId,
      ready,
      error,
      switchWorkspace,
      refresh,
      createWorkspace,
      updateWorkspace,
      deleteWorkspace,
    ],
  );

  if (userId && !ready) {
    return (
      <div className="workspace-loading" role="status" aria-live="polite">
        <span className="workspace-loading__dot" aria-hidden="true" />
        Loading workspace…
      </div>
    );
  }

  return (
    <WorkspaceContext.Provider value={value}>
      <div key={activeWorkspaceId ?? 'no-workspace'} className="workspace-boundary">
        {children}
      </div>
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return context;
}

export function useWorkspaceOptional() {
  return useContext(WorkspaceContext);
}

export default WorkspaceContext;
