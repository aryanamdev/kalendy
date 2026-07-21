import { Prisma } from "@/generated/prisma/client";
import { db } from "./client";
import { tenantScopedClient, type TenantScopedClient } from "./tenant-scope";

/**
 * Runs `fn` inside a transaction scoped to one organization: the Postgres RLS session GUC
 * (ARCHITECTURE.md §2) is set for the transaction's lifetime, and the client passed to `fn` is
 * the tenant-scoping extension from tenant-scope.ts — so every query is both RLS-checked at the
 * database and pre-filtered at the application layer. A mutation and the audit-log row it
 * produces (see src/server/audit.ts) run in this same transaction, so they commit or roll back
 * together.
 */
export async function withOrgContext<T>(
  organizationId: string,
  fn: (scopedDb: TenantScopedClient) => Promise<T>,
): Promise<T> {
  const scoped = tenantScopedClient(db, organizationId);
  return scoped.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`SELECT set_config('app.current_org_id', ${organizationId}, true)`,
    );
    return fn(tx as unknown as TenantScopedClient);
  });
}

/** Platform-admin scope: sees only platform-level (organizationId IS NULL) rows. */
export async function withPlatformAdminContext<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT set_config('app.is_platform_admin', 'true', true)`);
    return fn(tx);
  });
}

/**
 * A user's own membership list spans every organization they belong to by definition — it can
 * never be scoped to one `app.current_org_id` GUC. `OrganizationMember` carries one extra,
 * SELECT-only RLS policy for exactly this (see the migration): a row is also visible when
 * `userId` matches this GUC, regardless of org. Nothing else about tenant isolation changes —
 * writes to `OrganizationMember` are still gated by the strict per-org policy alone.
 */
export async function withUserContext<T>(
  userId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw(Prisma.sql`SELECT set_config('app.current_user_id', ${userId}, true)`);
    return fn(tx);
  });
}

/**
 * Looking up an invite by its bearer token happens before we know which org it belongs to — see
 * the `invite_token_lookup` RLS policy (migrations) for why this needs its own GUC rather than
 * `withOrgContext`/`withUserContext`. Scoped to exactly the one row whose `tokenHash` matches.
 */
export async function withInviteTokenLookupContext<T>(
  tokenHash: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`SELECT set_config('app.lookup_token_hash', ${tokenHash}, true)`,
    );
    return fn(tx);
  });
}

/**
 * Public API authentication (phase-16-platform.md §1) starts from a bearer key, not an org
 * membership — same class of problem as invite-token lookup above. Scoped to exactly the one
 * `ApiKey` row whose `hashedKey` matches.
 */
export async function withApiKeyLookupContext<T>(
  hashedKey: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`SELECT set_config('app.lookup_api_key_hash', ${hashedKey}, true)`,
    );
    return fn(tx);
  });
}
