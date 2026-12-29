import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkspaceSummary } from "../../../src/features/workspaces/api";

const { fetchWorkspacesMock, fetchCurrentWorkspaceMock } = vi.hoisted(() => ({
  fetchWorkspacesMock: vi.fn(),
  fetchCurrentWorkspaceMock: vi.fn(),
}));

vi.mock("../../../src/features/workspaces/api", () => ({
  fetchWorkspaces: fetchWorkspacesMock,
  fetchCurrentWorkspace: fetchCurrentWorkspaceMock,
}));

import { ACTIVE_WORKSPACE_STORAGE_KEY, useActiveWorkspace } from "../../../src/features/workspaces/hooks";

const wsPersonal: WorkspaceSummary = {
  id: "ws-personal",
  name: "Personal",
  slug: "personal-a",
  kind: "personal",
  role: "owner",
  createdAt: "2026-01-01T00:00:00.000Z",
};

const wsTeam: WorkspaceSummary = {
  id: "ws-team",
  name: "Engineering",
  slug: "engineering",
  kind: "team",
  role: "member",
  createdAt: "2026-01-02T00:00:00.000Z",
};

function createWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

describe("useActiveWorkspace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("defaults to personal workspace, allows switching, and clears stale state on user change", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    fetchWorkspacesMock.mockResolvedValue({
      ok: true,
      workspaces: [wsPersonal, wsTeam],
    });
    fetchCurrentWorkspaceMock.mockImplementation(async (id: string) => ({
      ok: true,
      workspace: id === wsTeam.id ? wsTeam : wsPersonal,
    }));

    const { result, rerender } = renderHook(
      ({ userId }: { userId: string | null }) => useActiveWorkspace(userId),
      {
        initialProps: { userId: "user-a" as string | null },
        wrapper: createWrapper(queryClient),
      },
    );

    await waitFor(() => expect(result.current.verifiedWorkspace?.id).toBe("ws-personal"));
    expect(localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBe("ws-personal");

    // Switching persists the active workspace and verifies it with the server.
    act(() => {
      result.current.setActiveWorkspaceId("ws-team");
    });
    await waitFor(() => expect(result.current.verifiedWorkspace?.id).toBe("ws-team"));
    expect(localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBe("ws-team");

    // External sign-out (userId -> null) must clear stored ID and cached queries.
    rerender({ userId: null });
    await waitFor(() => expect(result.current.activeWorkspace).toBeNull());
    expect(localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBeNull();
    expect(queryClient.getQueryData(["workspaces", "user-a"])).toBeUndefined();
    expect(
      queryClient.getQueryData(["workspace-current", "user-a", "ws-team"]),
    ).toBeUndefined();
  });

  it("falls back to personal workspace when stored ID does not belong to the user", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    localStorage.setItem(ACTIVE_WORKSPACE_STORAGE_KEY, "foreign-workspace-id");

    fetchWorkspacesMock.mockResolvedValue({
      ok: true,
      workspaces: [wsPersonal],
    });
    fetchCurrentWorkspaceMock.mockResolvedValue({
      ok: true,
      workspace: wsPersonal,
    });

    const { result } = renderHook(() => useActiveWorkspace("user-b"), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => expect(result.current.verifiedWorkspace?.id).toBe("ws-personal"));
    expect(localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBe("ws-personal");
  });

  it("clears previous user cache and resolves new user workspace on direct user-a -> user-b switch", async () => {
    const wsB: WorkspaceSummary = {
      id: "ws-personal-b",
      name: "Personal B",
      slug: "personal-b",
      kind: "personal",
      role: "owner",
      createdAt: "2026-01-03T00:00:00.000Z",
    };

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    let activeUser: "a" | "b" = "a";
    fetchWorkspacesMock.mockImplementation(async () => ({
      ok: true,
      workspaces: activeUser === "a" ? [wsPersonal, wsTeam] : [wsB],
    }));
    fetchCurrentWorkspaceMock.mockImplementation(async (id: string) => ({
      ok: true,
      workspace: id === wsB.id ? wsB : id === wsTeam.id ? wsTeam : wsPersonal,
    }));

    const { result, rerender } = renderHook(
      ({ userId }: { userId: string | null }) => useActiveWorkspace(userId),
      {
        initialProps: { userId: "user-a" as string | null },
        wrapper: createWrapper(queryClient),
      },
    );

    await waitFor(() => expect(result.current.verifiedWorkspace?.id).toBe("ws-personal"));
    act(() => {
      result.current.setActiveWorkspaceId("ws-team");
    });
    await waitFor(() => expect(result.current.verifiedWorkspace?.id).toBe("ws-team"));

    // Switch directly to user-b without signing out through null first.
    activeUser = "b";
    rerender({ userId: "user-b" });

    await waitFor(() => expect(result.current.verifiedWorkspace?.id).toBe("ws-personal-b"));
    expect(localStorage.getItem(ACTIVE_WORKSPACE_STORAGE_KEY)).toBe("ws-personal-b");
    expect(queryClient.getQueryData(["workspaces", "user-a"])).toBeUndefined();
    expect(
      queryClient.getQueryData(["workspace-current", "user-a", "ws-team"]),
    ).toBeUndefined();
  });
});
