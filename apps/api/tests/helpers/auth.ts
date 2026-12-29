import { expect } from "vitest";
import { app } from "../../src/app.js";
import { env } from "../../src/env.js";

export interface TestSession {
  userId: string;
  cookie: string;
  workspaceId: string;
}

export function extractCookieHeader(response: Response): string {
  const rawCookies = response.headers.getSetCookie();
  expect(rawCookies.length).toBeGreaterThan(0);
  return rawCookies.map((cookie) => cookie.split(";")[0]).join("; ");
}

export async function signUpTestUser(params: {
  name: string;
  email: string;
  password?: string;
}): Promise<TestSession> {
  const res = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: env.WEB_ORIGIN,
    },
    body: JSON.stringify({
      name: params.name,
      email: params.email,
      password: params.password ?? "Password123!",
    }),
  });

  if (res.status !== 200) {
    throw new Error(
      `Expected sign-up 200, got ${res.status}: ${await res.clone().text()}`,
    );
  }

  const body = (await res.json()) as { user: { id: string; email: string } };
  const cookie = extractCookieHeader(res);

  const wsRes = await app.request("/api/workspaces/current", {
    headers: { Cookie: cookie },
  });
  if (wsRes.status !== 200) {
    throw new Error(
      `Expected /api/workspaces/current 200, got ${wsRes.status}: ${await wsRes.clone().text()}`,
    );
  }
  const wsBody = (await wsRes.json()) as { workspace: { id: string } };

  return {
    userId: body.user.id,
    cookie,
    workspaceId: wsBody.workspace.id,
  };
}
