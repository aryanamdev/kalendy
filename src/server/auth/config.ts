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
  providers:
    googleClientId && googleClientSecret
      ? [Google({ allowDangerousEmailAccountLinking: true })]
      : [],
  pages: {
    signIn: "/login",
    error: "/login",
  },
  callbacks: {
    /**
     * phase-1-foundation.md §4.1: an OAuth sign-in whose email matches an existing credentials
     * account links to it only if that account's email is already verified — otherwise this
     * would be an account-takeover vector (attacker registers your email, you "prove" it by
     * signing in with Google). `allowDangerousEmailAccountLinking` above is what makes the
     * adapter link by email at all; this callback is what makes that link conditional.
     */
    async signIn({ user, account }) {
      if (account?.provider !== "google" || !user.email) return true;

      const existing = await db.user.findUnique({
        where: { email: user.email },
        select: { id: true, emailVerified: true, accounts: { select: { provider: true } } },
      });

      if (!existing) return true;
      const alreadyLinkedToGoogle = existing.accounts.some((a) => a.provider === "google");
      if (alreadyLinkedToGoogle) return true;

      if (!existing.emailVerified) {
        // Surfaced by the /login page's `error` param — see pages.error above.
        return "/login?error=VerifyOriginalAccountFirst";
      }
      return true;
    },
  },
});
