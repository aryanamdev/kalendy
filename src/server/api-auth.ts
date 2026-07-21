import { hashToken } from "@/lib/crypto";
import { publicApiRateLimiter } from "@/lib/rate-limit";
import { withApiKeyLookupContext, withOrgContext } from "@/server/db/org-context";

export interface ApiKeyAuth {
  organizationId: string;
  apiKeyId: string;
  /** Attributed as the actor on audit rows the public API produces — see the docstring below. */
  createdByUserId: string;
}

/**
 * Authenticates a public API request by its bearer key (phase-16-platform.md §2). Looks the key
 * up by hash (see `withApiKeyLookupContext`'s docstring for why that needs its own RLS context),
 * then — once the organization is known — records `lastUsedAt` through the normal tenant-scoped
 * write path. Returns `null` for a missing, unknown, or revoked key; callers respond 401.
 *
 * Every existing service function (`createCustomer`, `createAppointment`, ...) takes a required
 * `actorUserId` for its audit row — there's no separate "system actor" plumbing for them, and
 * adding one would ripple through every caller for a Phase-16-only need. A key has no user of its
 * own, so the key's creator is attributed instead: the audit trail reads as "done via an API key
 * created by X," which is honest and traceable without changing those functions' signatures.
 */
export async function authenticateApiKey(rawKey: string | null): Promise<ApiKeyAuth | null> {
  if (!rawKey) return null;
  const hashedKey = hashToken(rawKey);

  const key = await withApiKeyLookupContext(hashedKey, (tx) =>
    tx.apiKey.findFirst({ where: { hashedKey } }),
  );
  if (!key || key.revokedAt) return null;

  await withOrgContext(key.organizationId, (scopedDb) =>
    scopedDb.apiKey.update({ where: { id: key.id }, data: { lastUsedAt: new Date() } }),
  );

  return {
    organizationId: key.organizationId,
    apiKeyId: key.id,
    createdByUserId: key.createdByUserId,
  };
}

/** 401 vs 429 vs the authenticated key — the one auth+throttle gate every `/api/v1/*` route uses. */
export async function requireApiKey(
  req: Request,
): Promise<{ auth: ApiKeyAuth } | { error: Response }> {
  const header = req.headers.get("authorization");
  const rawKey = header?.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;

  const auth = await authenticateApiKey(rawKey);
  if (!auth) {
    return { error: Response.json({ error: "Invalid or missing API key." }, { status: 401 }) };
  }
  if (!publicApiRateLimiter.consume(auth.apiKeyId)) {
    return { error: Response.json({ error: "Rate limit exceeded." }, { status: 429 }) };
  }
  return { auth };
}
