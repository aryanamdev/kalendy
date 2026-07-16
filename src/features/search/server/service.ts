import { Prisma } from "@/generated/prisma/client";
import type { TenantScopedClient } from "@/server/db/tenant-scope";

/**
 * phase-1-foundation.md §4.9: Postgres full-text/fuzzy search over `OrganizationMember` joined to
 * `User`, using the `pg_trgm` GIN indexes already on `User.name`/`User.email` (schema.prisma).
 * `similarity()` has no Prisma query-builder equivalent, so this is necessarily raw SQL —
 * ARCHITECTURE.md §2 flags raw queries as a review item specifically so the org-scoping is never
 * silently dropped; `organizationId` is parameterized explicitly below rather than relying on the
 * RLS layer alone, even though `scopedDb` is already running inside an org-scoped transaction.
 */
export async function searchMembers(
  scopedDb: TenantScopedClient,
  organizationId: string,
  query: string,
  limit: number,
) {
  return scopedDb.$queryRaw<
    {
      memberId: string;
      userId: string;
      name: string;
      email: string;
      roleName: string;
      score: number;
    }[]
  >(
    Prisma.sql`
      SELECT
        om.id AS "memberId",
        u.id AS "userId",
        u.name AS "name",
        u.email::text AS "email",
        r.name AS "roleName",
        GREATEST(similarity(u.name, ${query}), similarity(u.email::text, ${query})) AS "score"
      FROM "OrganizationMember" om
      JOIN "User" u ON u.id = om."userId"
      JOIN "Role" r ON r.id = om."roleId"
      WHERE om."organizationId" = ${organizationId}
        AND om.status = 'ACTIVE'
        AND (u.name ILIKE ${"%" + query + "%"} OR u.email::text ILIKE ${"%" + query + "%"}
             OR similarity(u.name, ${query}) > 0.2 OR similarity(u.email::text, ${query}) > 0.2)
      ORDER BY "score" DESC
      LIMIT ${limit}
    `,
  );
}
