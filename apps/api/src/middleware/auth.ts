import { createMiddleware } from "hono/factory";
import { auth } from "../auth.js";
import { UnauthorizedError } from "../lib/errors.js";
import type { AppHonoEnv } from "./types.js";

export const requireSession = createMiddleware<AppHonoEnv>(async (c, next) => {
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) {
    throw new UnauthorizedError("Authentication required.");
  }

  c.set("authUser", session.user);
  c.set("authSession", session.session);
  await next();
});
