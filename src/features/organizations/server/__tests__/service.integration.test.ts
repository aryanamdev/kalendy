import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "../service";
import { DEFAULT_ROLE_PERMISSIONS } from "@/lib/permissions";

async function registerAndVerify(email: string, name: string) {
  const { user, session } = await authService.registerUser(
    { name, email, password: "correct-horse-battery-93!" },
    freshMeta(),
  );
  await db.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } });
  return { user: { ...user, emailVerified: new Date() }, sessionToken: session.sessionToken };
}

describe("organizations service", () => {
  beforeEach(async () => {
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

  it("seeds all four system roles with the documented default permission matrix", async () => {
    const { user, sessionToken } = await registerAndVerify("owner@test.local", "Owner");
    const org = await orgService.createOrganization(user, sessionToken, {
      name: "Glow Salon",
      timezone: "UTC",
      defaultCurrency: "USD",
    });

    const roles = await withOrgContext(org.id, (tx) =>
      tx.role.findMany({ include: { permissions: { include: { permission: true } } } }),
    );
    expect(roles).toHaveLength(4);

    for (const roleName of ["Owner", "Admin", "Manager", "Staff"] as const) {
      const role = roles.find((r) => r.name === roleName)!;
      const grantedKeys = new Set(role.permissions.map((p) => p.permission.key));
      const expectedKeys = DEFAULT_ROLE_PERMISSIONS[roleName];
      expect(grantedKeys.size).toBe(expectedKeys.length);
      for (const key of expectedKeys) expect(grantedKeys.has(key)).toBe(true);
    }

    const ownerRole = roles.find((r) => r.name === "Owner")!;
    expect(ownerRole.isOwnerRole).toBe(true);
    expect(ownerRole.isSystem).toBe(true);
  });

  it("makes the creator the sole ACTIVE Owner member and starts a TRIALING subscription", async () => {
    const { user, sessionToken } = await registerAndVerify("owner2@test.local", "Owner Two");
    const org = await orgService.createOrganization(user, sessionToken, {
      name: "Fresh Cuts",
      timezone: "UTC",
      defaultCurrency: "USD",
    });

    const { members, subscription } = await withOrgContext(org.id, async (tx) => ({
      members: await tx.organizationMember.findMany({ include: { role: true } }),
      subscription: await tx.subscription.findFirst({ include: { plan: true } }),
    }));

    expect(members).toHaveLength(1);
    expect(members[0]!.userId).toBe(user.id);
    expect(members[0]!.role.isOwnerRole).toBe(true);
    expect(members[0]!.status).toBe("ACTIVE");

    expect(subscription).not.toBeNull();
    expect(subscription!.status).toBe("TRIALING");
    expect(subscription!.trialEndsAt).not.toBeNull();
  });

  it("blocks org creation for a user with an unverified email", async () => {
    const { user: unverified, session } = await authService.registerUser(
      { name: "Unverified", email: "unverified@test.local", password: "correct-horse-battery-93!" },
      freshMeta(),
    );
    await expect(
      orgService.createOrganization(unverified, session.sessionToken, {
        name: "Should Fail",
        timezone: "UTC",
        defaultCurrency: "USD",
      }),
    ).rejects.toThrow(/verify your email/i);
  });

  it("gives each new organization a unique, collision-suffixed slug", async () => {
    const { user: u1, sessionToken: s1 } = await registerAndVerify("a@test.local", "A");
    const { user: u2, sessionToken: s2 } = await registerAndVerify("b@test.local", "B");
    const org1 = await orgService.createOrganization(u1, s1, {
      name: "Beauty Bar",
      timezone: "UTC",
      defaultCurrency: "USD",
    });
    const org2 = await orgService.createOrganization(u2, s2, {
      name: "Beauty Bar",
      timezone: "UTC",
      defaultCurrency: "USD",
    });
    expect(org1.slug).toBe("beauty-bar");
    expect(org2.slug).toBe("beauty-bar-2");
  });
});
