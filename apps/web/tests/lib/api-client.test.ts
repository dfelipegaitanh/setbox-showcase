import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiFetch } from "../../src/lib/api-client";

describe("apiFetch", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends credentials, x-workspace-id header when valid, and JSON content type", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const data = await apiFetch<{ ok: boolean }>("/api/tasks", {
      method: "POST",
      workspaceId: "ws-123",
      body: JSON.stringify({ title: "Buy milk" }),
    });

    expect(data).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Headers;
    expect(init.credentials).toBe("include");
    expect(headers.get("x-workspace-id")).toBe("ws-123");
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("omits x-workspace-id when blank and handles FormData without forcing JSON header", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    const formData = new FormData();
    formData.append("file", "content");
    const data = await apiFetch<null>("/api/upload", {
      method: "POST",
      workspaceId: "   ",
      body: formData,
    });

    expect(data).toBeNull();
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Headers;
    expect(headers.has("x-workspace-id")).toBe(false);
    expect(headers.has("Content-Type")).toBe(false);
  });

  it("throws typed ApiError with server code and message on non-2xx responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              ok: false,
              error: "forbidden",
              message: "You do not have access to the requested workspace.",
            }),
            { status: 403, headers: { "Content-Type": "application/json" } },
          ),
      ),
    );

    await expect(apiFetch("/api/workspaces/current")).rejects.toMatchObject({
      name: "ApiError",
      status: 403,
      code: "forbidden",
      message: "You do not have access to the requested workspace.",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("Internal error", { status: 500 })),
    );

    await expect(apiFetch("/api/boom")).rejects.toMatchObject({
      name: "ApiError",
      status: 500,
      code: "request_failed",
      message: "Request failed (500)",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({}), { status: 400 })),
    );
    await expect(apiFetch("/api/empty-err")).rejects.toBeInstanceOf(ApiError);
  });

  it("preserves explicit Content-Type header and tolerates non-JSON 200 responses", async () => {
    const fetchMock = vi.fn(async () => new Response("plain ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await apiFetch<null>("/api/raw", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: "hello",
    });

    expect(res).toBeNull();
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const headers = init.headers as Headers;
    expect(headers.get("Content-Type")).toBe("text/plain");
  });
});
