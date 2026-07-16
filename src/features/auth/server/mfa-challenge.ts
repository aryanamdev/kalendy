import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Stateless, signed "password verified, MFA pending" challenge — issued by `auth.login` when the
 * account has MFA enabled, consumed by `auth.verifyMfaLogin`. No database row: a real session
 * (and its cookie) is only created once the TOTP code checks out, so a stolen challenge token is
 * useless without the authenticator device. 5-minute TTL, HMAC-signed with AUTH_SECRET so it
 * can't be forged or extended by the client.
 */
const CHALLENGE_TTL_MS = 5 * 60 * 1000;

function getSecret(): string {
  const secret = process.env["AUTH_SECRET"];
  if (!secret) throw new Error("AUTH_SECRET is not set.");
  return secret;
}

export function issueMfaChallenge(userId: string): string {
  const expiresAt = Date.now() + CHALLENGE_TTL_MS;
  const payload = `${userId}.${expiresAt}`;
  const signature = createHmac("sha256", getSecret()).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

export function verifyMfaChallenge(token: string): string | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [userId, expiresAtRaw, signature] = parts;
  const payload = `${userId}.${expiresAtRaw}`;
  const expectedSignature = createHmac("sha256", getSecret()).update(payload).digest("base64url");

  const a = Buffer.from(signature ?? "");
  const b = Buffer.from(expectedSignature);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  const expiresAt = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return null;

  return userId ?? null;
}
