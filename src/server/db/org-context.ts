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
