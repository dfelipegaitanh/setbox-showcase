import { schema } from "@setbox/db";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "./db.js";
import { env } from "./env.js";
import { provisionPersonalWorkspace } from "./modules/workspaces/service.js";

const googleClientId = env.GOOGLE_CLIENT_ID?.trim();
const googleClientSecret = env.GOOGLE_CLIENT_SECRET?.trim();

const socialProviders =
  googleClientId && googleClientSecret
    ? {
        google: {
          clientId: googleClientId,
          clientSecret: googleClientSecret,
          // Basic login scopes only. Sensitive Calendar scope (calendar.events)
          // is requested separately via incremental auth when connecting Calendar (Phase 3).
          scope: ["openid", "email", "profile"],
        },
      }
    : undefined;

export const isGoogleAuthEnabled = Boolean(socialProviders?.google);

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: [env.WEB_ORIGIN, env.BETTER_AUTH_URL],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
    },
  }),
  emailAndPassword: {
    enabled: true,
  },
  ...(socialProviders ? { socialProviders } : {}),
  databaseHooks: {
    user: {
      create: {
        // Multi-tenant from day one: every new user gets a personal workspace atomically.
        after: async (createdUser) => {
          await provisionPersonalWorkspace(db, createdUser.id);
        },
      },
    },
  },
});
