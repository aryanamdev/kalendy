import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { db } from "@/server/db/client";

/**
 * OAuth only — credentials login is a custom tRPC mutation (src/features/auth/server) backed by
 * the same Session table via src/server/auth/session.ts, because this Auth.js version's
 * Credentials provider is JWT-only regardless of the configured session strategy (verified
 * against @auth/core's source before building this — see docs/phase-1-foundation.md §4.1) and
 * ARCHITECTURE.md §3 requires revocable database sessions for every auth method.
 *
 * Google is registered only when credentials are configured, so local development without a
 * Google OAuth app doesn't crash — sign-in with Google simply won't appear as an option.
 */
const googleClientId = process.env["AUTH_GOOGLE_ID"];
const googleClientSecret = process.env["AUTH_GOOGLE_SECRET"];

export const {
  handlers: { GET, POST },
  auth,
} = NextAuth({
  adapter: PrismaAdapter(db),
  session: { strategy: "database" },
  providers: googleClientId && googleClientSecret ? [Google] : [],
  pages: {
    signIn: "/login",
    error: "/login",
  },
});
