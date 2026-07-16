import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "../client";
import { withOrgContext, withPlatformAdminContext } from "../org-context";

/**
 * Integration tests against the real dev database and its real Postgres RLS policies — per
 * ARCHITECTURE.md §15, cross-tenant isolation is tested directly (both application-layer and
 * database-layer independently), not mocked. Run with a Postgres instance up
 * (`docker compose up -d`) and migrations applied.
 */
describe("tenant isolation", () => {
  beforeEach(async () => {
    await db.organizationMember.deleteMany({});
    await db.role.deleteMany({});
    await db.organization.deleteMany({});
    await db.user.deleteMany({});
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  async function seedTwoOrgs() {
    const user = await db.user.create({
      data: { email: "owner@test.local", name: "Test Owner", emailVerified: new Date() },
    });
    const orgA = await db.organization.create({
      data: { name: "Org A", slug: "org-a", createdByUserId: user.id },
    });
    const orgB = await db.organization.create({
      data: { name: "Org B", slug: "org-b", createdByUserId: user.id },
    });
    return { user, orgA, orgB };
  }

  it("app-layer: a tenant-scoped client cannot list another tenant's rows", async () => {
    const { orgA, orgB } = await seedTwoOrgs();
    await withOrgContext(orgA.id, (scoped) =>
      scoped.role.create({
        data: { organizationId: orgA.id, name: "Owner", isSystem: true, isOwnerRole: true },
      }),
    );

    const seenFromOrgB = await withOrgContext(orgB.id, (scoped) => scoped.role.findMany({}));
    expect(seenFromOrgB).toHaveLength(0);

    const seenFromOrgA = await withOrgContext(orgA.id, (scoped) => scoped.role.findMany({}));
    expect(seenFromOrgA).toHaveLength(1);
  });

  it("app-layer: findUnique-by-id across tenants fails closed as not-found, not a leak", async () => {
    const { orgA, orgB } = await seedTwoOrgs();
    const roleA = await withOrgContext(orgA.id, (scoped) =>
      scoped.role.create({
        data: { organizationId: orgA.id, name: "Owner", isSystem: true, isOwnerRole: true },
      }),
    );

    // organizationId is injected alongside id (tenant-scope.ts) so Prisma's own "no matching
    // row" semantics apply: findUnique resolves null (not an error) — same as a real missing id.
    const seenFromOrgB = await withOrgContext(orgB.id, (scoped) =>
      scoped.role.findUnique({ where: { id: roleA.id } }),
    );
    expect(seenFromOrgB).toBeNull();

    await expect(
      withOrgContext(orgB.id, (scoped) =>
        scoped.role.findUniqueOrThrow({ where: { id: roleA.id } }),
      ),
    ).rejects.toThrow();

    await expect(
      withOrgContext(orgB.id, (scoped) =>
        scoped.role.update({ where: { id: roleA.id }, data: { name: "Hijacked" } }),
      ),
    ).rejects.toThrow();
  });

  it("database-layer: Postgres RLS independently blocks cross-tenant reads via raw SQL", async () => {
    const { orgA, orgB } = await seedTwoOrgs();
    await withOrgContext(orgA.id, (scoped) =>
      scoped.role.create({
        data: { organizationId: orgA.id, name: "Owner", isSystem: true, isOwnerRole: true },
      }),
    );

    const rows = await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SELECT set_config('app.current_org_id', '${orgB.id}', true)`);
      return tx.$queryRawUnsafe<{ id: string }[]>(`SELECT id FROM "Role"`);
    });
    expect(rows).toHaveLength(0);
  });

  it("audit log: the append-only trigger rejects real tampering but not present", async () => {
    const { orgA } = await seedTwoOrgs();
    const auditRow = await withOrgContext(orgA.id, (scoped) =>
      scoped.auditLog.create({
        data: {
          organizationId: orgA.id,
          action: "test.event",
          entityType: "Organization",
          entityId: orgA.id,
          actorType: "SYSTEM",
        },
      }),
    );

    await expect(
      db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SELECT set_config('app.current_org_id', '${orgA.id}', true)`);
        await tx.$executeRawUnsafe(
          `UPDATE "AuditLog" SET action = 'tampered' WHERE id = '${auditRow.id}'`,
        );
      }),
    ).rejects.toThrow(/append-only/i);

    await expect(
      db.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`SELECT set_config('app.current_org_id', '${orgA.id}', true)`);
        await tx.$executeRawUnsafe(`DELETE FROM "AuditLog" WHERE id = '${auditRow.id}'`);
      }),
    ).rejects.toThrow(/append-only/i);
  });

  it("audit log: deleting an organization orphans (never destroys) its audit rows", async () => {
    const { orgA, orgB } = await seedTwoOrgs();
    const auditRow = await withOrgContext(orgA.id, (scoped) =>
      scoped.auditLog.create({
        data: {
          organizationId: orgA.id,
          action: "test.event",
          entityType: "Organization",
          entityId: orgA.id,
          actorType: "SYSTEM",
        },
      }),
    );

    await db.organization.delete({ where: { id: orgA.id } });

    // Orphaned rows (organizationId IS NULL) are platform-admin-only under RLS — a tenant query,
    // even from an unrelated org, must not see them.
    const seenByTenant = await withOrgContext(orgB.id, (scoped) =>
      scoped.auditLog.findUnique({ where: { id: auditRow.id } }).catch(() => null),
    );
    expect(seenByTenant).toBeNull();

    const seenByPlatform = await withPlatformAdminContext((tx) =>
      tx.auditLog.findUnique({ where: { id: auditRow.id } }),
    );
    expect(seenByPlatform).not.toBeNull();
    expect(seenByPlatform?.organizationId).toBeNull();
    expect(seenByPlatform?.action).toBe("test.event");
  });
});
