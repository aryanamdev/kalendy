import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as servicesService from "@/features/services/server/service";
import * as packagesService from "../service";

async function createVerifiedOrgWithServices(email: string, orgName: string) {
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
  const svcA = await withOrgContext(org.id, (scopedDb) =>
    servicesService.createService(scopedDb, org.id, verifiedUser.id, {
      name: "Haircut",
      durationMinutes: 30,
      price: 45,
      currency: "USD",
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      requiresRoom: false,
    }),
  );
  const svcB = await withOrgContext(org.id, (scopedDb) =>
    servicesService.createService(scopedDb, org.id, verifiedUser.id, {
      name: "Blowout",
      durationMinutes: 20,
      price: 30,
      currency: "USD",
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      requiresRoom: false,
    }),
  );
  return { user: verifiedUser, org, svcA, svcB };
}

describe("packages service", () => {
  beforeEach(async () => {
    await db.packageItem.deleteMany({});
    await db.package.deleteMany({});
    await db.service.deleteMany({});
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

  it("creates a package with items in one transaction", async () => {
    const { user, org, svcA, svcB } = await createVerifiedOrgWithServices(
      "owner1@test.local",
      "Salon One",
    );

    const pkg = await withOrgContext(org.id, (scopedDb) =>
      packagesService.createPackage(scopedDb, org.id, user.id, {
        name: "Starter Bundle",
        price: 100,
        items: [
          { serviceId: svcA.id, quantity: 2 },
          { serviceId: svcB.id, quantity: 1 },
        ],
      }),
    );

    const items = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.packageItem.findMany({ where: { packageId: pkg.id } }),
    );
    expect(items).toHaveLength(2);
  });

  it("replaces package items atomically on update", async () => {
    const { user, org, svcA, svcB } = await createVerifiedOrgWithServices(
      "owner2@test.local",
      "Salon Two",
    );
    const pkg = await withOrgContext(org.id, (scopedDb) =>
      packagesService.createPackage(scopedDb, org.id, user.id, {
        name: "Starter Bundle",
        price: 100,
        items: [{ serviceId: svcA.id, quantity: 1 }],
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      packagesService.updatePackage(scopedDb, org.id, user.id, {
        packageId: pkg.id,
        items: [{ serviceId: svcB.id, quantity: 3 }],
      }),
    );

    const items = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.packageItem.findMany({ where: { packageId: pkg.id } }),
    );
    expect(items).toHaveLength(1);
    expect(items[0]!.serviceId).toBe(svcB.id);
    expect(items[0]!.quantity).toBe(3);
  });

  it("cross-tenant: an org cannot see another org's packages", async () => {
    const {
      user: userA,
      org: orgA,
      svcA,
    } = await createVerifiedOrgWithServices("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrgWithServices("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      packagesService.createPackage(scopedDb, orgA.id, userA.id, {
        name: "Starter Bundle",
        price: 100,
        items: [{ serviceId: svcA.id, quantity: 1 }],
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) => scopedDb.package.findMany({}));
    expect(seenFromB).toHaveLength(0);
  });
});
