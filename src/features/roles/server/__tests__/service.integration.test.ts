import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as rolesService from "../service";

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

describe("roles service — owner-exclusive permission escalation guard", () => {
  beforeEach(async () => {
    await db.organizationFeatureOverride.deleteMany({});
    await db.rolePermission.deleteMany({});
    await db.role.deleteMany({});
    await db.session.deleteMany({});
    await db.organizationMember.deleteMany({});
    await db.subscription.deleteMany({});
    await db.organization.deleteMany({});
    await db.emailVerificationToken.deleteMany({});
    await db.user.deleteMany({});
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("rejects a non-Owner actor granting billing:manage to an existing role via updateRole", async () => {
    const { user, org } = await createVerifiedOrg("owner1@test.local", "Salon One");
    const adminRole = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.role.findFirstOrThrow({ where: { name: "Admin" } }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        rolesService.updateRole(scopedDb, org.id, user.id, false, {
          roleId: adminRole.id,
          permissionKeys: ["members:view", "billing:manage"],
        }),
      ),
    ).rejects.toThrow(/only the owner/i);

    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.rolePermission.findMany({
        where: { roleId: adminRole.id },
        include: { permission: true },
      }),
    );
    expect(reloaded.some((rp) => rp.permission.key === "billing:manage")).toBe(false);
  });

  it("rejects granting organization:delete or members:transfer_ownership the same way", async () => {
    const { user, org } = await createVerifiedOrg("owner2@test.local", "Salon Two");
    const adminRole = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.role.findFirstOrThrow({ where: { name: "Admin" } }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        rolesService.updateRole(scopedDb, org.id, user.id, false, {
          roleId: adminRole.id,
          permissionKeys: ["organization:delete"],
        }),
      ),
    ).rejects.toThrow(/only the owner/i);

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        rolesService.updateRole(scopedDb, org.id, user.id, false, {
          roleId: adminRole.id,
          permissionKeys: ["members:transfer_ownership"],
        }),
      ),
    ).rejects.toThrow(/only the owner/i);
  });

  it("allows the Owner to grant owner-exclusive permissions to another role", async () => {
    const { user, org } = await createVerifiedOrg("owner3@test.local", "Salon Three");
    const adminRole = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.role.findFirstOrThrow({ where: { name: "Admin" } }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      rolesService.updateRole(scopedDb, org.id, user.id, true, {
        roleId: adminRole.id,
        permissionKeys: ["members:view", "billing:manage"],
      }),
    );

    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.rolePermission.findMany({
        where: { roleId: adminRole.id },
        include: { permission: true },
      }),
    );
    expect(reloaded.some((rp) => rp.permission.key === "billing:manage")).toBe(true);
  });

  it("still allows a non-Owner to grant ordinary (non-exclusive) permissions", async () => {
    const { user, org } = await createVerifiedOrg("owner4@test.local", "Salon Four");
    const adminRole = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.role.findFirstOrThrow({ where: { name: "Admin" } }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      rolesService.updateRole(scopedDb, org.id, user.id, false, {
        roleId: adminRole.id,
        permissionKeys: ["members:view", "staff:view"],
      }),
    );

    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.rolePermission.findMany({
        where: { roleId: adminRole.id },
        include: { permission: true },
      }),
    );
    expect(reloaded.map((rp) => rp.permission.key).sort()).toEqual(["members:view", "staff:view"]);
  });

  it("rejects a non-Owner creating a custom role with an owner-exclusive permission", async () => {
    const { user, org } = await createVerifiedOrg("owner5@test.local", "Salon Five");
    const flag = await db.featureFlag.findUniqueOrThrow({ where: { key: "custom_roles" } });
    await withOrgContext(org.id, (scopedDb) =>
      scopedDb.organizationFeatureOverride.create({
        data: { organizationId: org.id, featureFlagId: flag.id, isEnabled: true },
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        rolesService.createRole(scopedDb, org.id, user.id, false, {
          name: "Sneaky Role",
          permissionKeys: ["billing:manage"],
        }),
      ),
    ).rejects.toThrow(/only the owner/i);
  });
});
