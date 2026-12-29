import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchCurrentWorkspace,
  fetchWorkspaces,
  type WorkspaceSummary,
} from "./api";

export const ACTIVE_WORKSPACE_STORAGE_KEY = "setbox:active-workspace-id";

function readStoredActiveWorkspace(): string | null {
  try {
    return localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredActiveWorkspace(workspaceId: string): void {
  try {
    localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, workspaceId);
  } catch {
    // Ignore storage errors (private mode / quota exceeded).
  }
}

export function clearStoredActiveWorkspace(): void {
  try {
    localStorage.removeItem(ACTIVE_WORKSPACE_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function useActiveWorkspace(userId: string | null) {
  const enabled = Boolean(userId);
  const queryClient = useQueryClient();
  const prevUserIdRef = useRef<string | null>(userId);
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    userId ? readStoredActiveWorkspace() : null,
  );

  // Clear stale workspace selection and cached queries whenever the authenticated user changes.
  useEffect(() => {
    if (prevUserIdRef.current !== userId) {
      if (prevUserIdRef.current !== null) {
        clearStoredActiveWorkspace();
        queryClient.removeQueries({ queryKey: ["workspaces"] });
        queryClient.removeQueries({ queryKey: ["workspace-current"] });
      }
      setSelectedId(userId ? readStoredActiveWorkspace() : null);
      prevUserIdRef.current = userId;
    }
  }, [queryClient, userId]);

  const workspacesQuery = useQuery({
    queryKey: ["workspaces", userId],
    queryFn: fetchWorkspaces,
    enabled,
  });

  const workspaces: WorkspaceSummary[] = workspacesQuery.data?.workspaces ?? [];

  const activeWorkspace = useMemo<WorkspaceSummary | null>(() => {
    if (!enabled || workspaces.length === 0) return null;
    if (selectedId) {
      const matched = workspaces.find((ws) => ws.id === selectedId);
      if (matched) return matched;
    }
    const personal = workspaces.find((ws) => ws.kind === "personal");
    return personal ?? workspaces[0] ?? null;
  }, [enabled, selectedId, workspaces]);

  useEffect(() => {
    if (!enabled || !activeWorkspace) return;
    if (selectedId !== activeWorkspace.id) {
      setSelectedId(activeWorkspace.id);
      writeStoredActiveWorkspace(activeWorkspace.id);
    }
  }, [enabled, activeWorkspace, selectedId]);

  const setActiveWorkspaceId = useCallback((workspaceId: string) => {
    setSelectedId(workspaceId);
    writeStoredActiveWorkspace(workspaceId);
  }, []);

  const currentWorkspaceQuery = useQuery({
    queryKey: ["workspace-current", userId, activeWorkspace?.id],
    queryFn: () => fetchCurrentWorkspace(activeWorkspace!.id),
    enabled: enabled && Boolean(activeWorkspace?.id),
  });

  return {
    workspaces,
    activeWorkspace,
    verifiedWorkspace: currentWorkspaceQuery.data?.workspace ?? null,
    setActiveWorkspaceId,
    isLoading:
      workspacesQuery.isPending ||
      (Boolean(activeWorkspace) && currentWorkspaceQuery.isPending),
    isError: workspacesQuery.isError || currentWorkspaceQuery.isError,
    refetch: async () => {
      await workspacesQuery.refetch();
      if (activeWorkspace?.id) {
        await currentWorkspaceQuery.refetch();
      }
    },
  };
}
