import { randomBytes } from "node:crypto";
import { stringifySetCookie, parseCookie } from "cookie";
import { db } from "@/server/db/client";

/**
 * Database-backed sessions, shared by both Auth.js's OAuth flow (config.ts) and our own
 * credentials login mutation (features/auth) — see docs/ARCHITECTURE.md §3: sessions must be
 * revocable on logout, password change, or admin action, which a stateless JWT cannot do. This
 * module replicates Auth.js's own cookie name/shape exactly (see the "Confirmed via source" note
 * in the Phase 1 auth design) so a session created by either path is read identically.
 */

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 days, matches Auth.js's default.
const useSecureCookies = process.env["NODE_ENV"] === "production";
export const SESSION_COOKIE_NAME = `${useSecureCookies ? "__Secure-" : ""}authjs.session-token`;

export function generateSessionToken(): string {
  return randomBytes(32).toString("hex");
}

export interface CreatedSession {
  sessionToken: string;
  expires: Date;
}

export async function createSession(
  userId: string,
  meta?: { ipAddress: string | null; userAgent: string | null },
): Promise<CreatedSession> {
  const sessionToken = generateSessionToken();
  const expires = new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000);
  await db.session.create({
    data: {
      sessionToken,
      userId,
      expires,
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent ?? null,
    },
  });
  return { sessionToken, expires };
}

export function serializeSessionCookie(session: CreatedSession): string {
  return stringifySetCookie({
    name: SESSION_COOKIE_NAME,
    value: session.sessionToken,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: useSecureCookies,
    expires: session.expires,
  });
}

export function serializeSessionCookieClear(): string {
  return stringifySetCookie({
    name: SESSION_COOKIE_NAME,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: useSecureCookies,
    maxAge: 0,
  });
}

export function readSessionTokenFromCookieHeader(cookieHeader: string | null): string | null {
  if (!cookieHeader) return null;
  const cookies = parseCookie(cookieHeader);
  return cookies[SESSION_COOKIE_NAME] ?? null;
}

export interface ResolvedSession {
  sessionToken: string;
  activeOrganizationId: string | null;
  user: {
    id: string;
    email: string;
    name: string;
    image: string | null;
    isPlatformAdmin: boolean;
    status: "ACTIVE" | "SUSPENDED";
    emailVerified: Date | null;
  };
}

export async function resolveSessionAndUser(sessionToken: string): Promise<ResolvedSession | null> {
  const session = await db.session.findUnique({
    where: { sessionToken },
    include: { user: true },
  });

  if (!session || session.expires < new Date()) {
    return null;
  }

  return {
    sessionToken: session.sessionToken,
    activeOrganizationId: session.activeOrganizationId,
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      image: session.user.image,
      isPlatformAdmin: session.user.isPlatformAdmin,
      status: session.user.status,
      emailVerified: session.user.emailVerified,
    },
  };
}

export async function destroySession(sessionToken: string): Promise<void> {
  await db.session.deleteMany({ where: { sessionToken } });
}

/** Used by password reset and "sign out everywhere" — ARCHITECTURE.md §3. */
export async function destroyAllSessionsForUser(userId: string): Promise<void> {
  await db.session.deleteMany({ where: { userId } });
}

/** Used by change-password: invalidate every *other* session, keep the caller signed in. */
export async function destroyOtherSessionsForUser(
  userId: string,
  currentSessionToken: string,
): Promise<void> {
  await db.session.deleteMany({ where: { userId, sessionToken: { not: currentSessionToken } } });
}

/** Has this user signed in from this IP before? Drives the "new login location" notification. */
export async function hasKnownSessionFromIp(userId: string, ipAddress: string): Promise<boolean> {
  const existing = await db.session.findFirst({ where: { userId, ipAddress } });
  return existing !== null;
}
