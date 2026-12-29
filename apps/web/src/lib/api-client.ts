export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export interface ApiFetchOptions extends RequestInit {
  workspaceId?: string | null;
}

interface ErrorPayload {
  error?: unknown;
  message?: unknown;
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {},
): Promise<T> {
  const { workspaceId, headers: rawHeaders, ...init } = options;
  const headers = new Headers(rawHeaders);

  if (workspaceId && workspaceId.trim().length > 0) {
    headers.set("x-workspace-id", workspaceId);
  }

  if (
    init.body !== undefined &&
    init.body !== null &&
    !(init.body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });

  let payload: unknown = null;
  if (res.status !== 204) {
    const text = await res.text();
    if (text.length > 0) {
      try {
        payload = JSON.parse(text) as unknown;
      } catch {
        payload = null;
      }
    }
  }

  if (!res.ok) {
    const errBody =
      payload && typeof payload === "object" ? (payload as ErrorPayload) : null;
    const code =
      typeof errBody?.error === "string" ? errBody.error : "request_failed";
    const message =
      typeof errBody?.message === "string"
        ? errBody.message
        : `Request failed (${res.status})`;
    throw new ApiError(res.status, code, message);
  }

  return payload as T;
}
