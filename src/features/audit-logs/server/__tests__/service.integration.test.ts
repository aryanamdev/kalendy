import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import { recordAudit } from "@/server/audit";
import * as auditLogsService from "../service";

async function createVerifiedOrg(email: string, orgName: string) {
  const { user, session } = await authService.registerUser(
    { name: "Owner", email, password: "correct-horse-battery-93!" },
    freshMeta(),
  );
  await db.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } });
  const verifiedUser = { ...user, emailVerified: new Date() };
  const org = await orgService.createOrganization(verifiedUser, session.sessionToken, {
    name: orgName,
    timezone: "UTC",
    defaultCurrency: "USD",
  });
  return { user: verifiedUser, org };
}

describe("audit logs — append-only guarantee and access control", () => {
  beforeEach(async () => {
    await db.organizationFeatureOverride.deleteMany({});
    await db.auditLog.deleteMany({});
    await db.session.deleteMany({});
    await db.organizationMember.deleteMany({});
    await db.rolePermission.deleteMany({});
    await db.role.deleteMany({});
    await db.subscription.deleteMany({});
    await db.organization.deleteMany({});
    await db.emailVerificationToken.deleteMany({});
    await db.user.deleteMany({});
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("rejects UPDATE on an AuditLog row at the database level", async () => {
    const { org } = await createVerifiedOrg("owner1@test.local", "Salon One");
    const entry = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.auditLog.findFirstOrThrow({ where: { organizationId: org.id } }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        scopedDb.auditLog.update({ where: { id: entry.id }, data: { action: "tampered" } }),
      ),
    ).rejects.toThrow();
  });

  it("rejects DELETE on an AuditLog row at the database level", async () => {
    const { org } = await createVerifiedOrg("owner2@test.local", "Salon Two");
    const entry = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.auditLog.findFirstOrThrow({ where: { organizationId: org.id } }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) => scopedDb.auditLog.delete({ where: { id: entry.id } })),
    ).rejects.toThrow();
  });

  it("paginates and resolves actor names", async () => {
    const { user, org } = await createVerifiedOrg("owner3@test.local", "Salon Three");
    await withOrgContext(org.id, (scopedDb) =>
      recordAudit(scopedDb, {
        organizationId: org.id,
        actorUserId: user.id,
        action: "test.event",
        entityType: "Test",
        entityId: "1",
      }),
    );

    const { rows } = await withOrgContext(org.id, (scopedDb) =>
      auditLogsService.listAuditLogs(scopedDb, { limit: 50 }),
    );
    const testEvent = rows.find((r) => r.action === "test.event");
    expect(testEvent).toBeDefined();
    expect(testEvent!.actorName).toBe("Owner");
  });

  it("rejects export without the audit_log_export feature", async () => {
    const { user, org } = await createVerifiedOrg("owner4@test.local", "Salon Four");

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        auditLogsService.exportAuditLogs(scopedDb, org.id, user.id),
      ),
    ).rejects.toThrow(/isn't included in your current plan/i);
  });

  it("exports a CSV once the audit_log_export feature is enabled", async () => {
    const { user, org } = await createVerifiedOrg("owner5@test.local", "Salon Five");
    const flag = await db.featureFlag.findUniqueOrThrow({ where: { key: "audit_log_export" } });
    await withOrgContext(org.id, (scopedDb) =>
      scopedDb.organizationFeatureOverride.create({
        data: { organizationId: org.id, featureFlagId: flag.id, isEnabled: true },
      }),
    );

    const { csv, rowCount } = await withOrgContext(org.id, (scopedDb) =>
      auditLogsService.exportAuditLogs(scopedDb, org.id, user.id),
    );
    expect(rowCount).toBeGreaterThan(0);
    expect(csv.split("\n")[0]).toContain("timestamp");
  });

  it("cross-tenant: an org cannot see another org's audit log", async () => {
    const { org: orgA } = await createVerifiedOrg("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrg("ownerB@test.local", "Org B");

    const { rows: rowsA } = await withOrgContext(orgA.id, (scopedDb) =>
      auditLogsService.listAuditLogs(scopedDb, { limit: 50 }),
    );
    const { rows: rowsB } = await withOrgContext(orgB.id, (scopedDb) =>
      auditLogsService.listAuditLogs(scopedDb, { limit: 50 }),
    );
    expect(rowsA.every((r) => r.organizationId === orgA.id)).toBe(true);
    expect(rowsB.every((r) => r.organizationId === orgB.id)).toBe(true);
    expect(rowsA.some((r) => rowsB.some((rb) => rb.id === r.id))).toBe(false);
  });
});
