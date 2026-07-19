import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as servicesService from "@/features/services/server/service";
import * as addonsService from "../service";

async function createVerifiedOrgWithService(email: string, orgName: string) {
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
  const svc = await withOrgContext(org.id, (scopedDb) =>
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
  return { user: verifiedUser, org, service: svc };
}

describe("addons service", () => {
  beforeEach(async () => {
    await db.serviceAddOnLink.deleteMany({});
    await db.serviceAddOn.deleteMany({});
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

  it("links then unlinks an add-on from a service", async () => {
    const { user, org, service } = await createVerifiedOrgWithService(
      "owner1@test.local",
      "Salon One",
    );
    const addOn = await withOrgContext(org.id, (scopedDb) =>
      addonsService.createAddOn(scopedDb, org.id, user.id, {
        name: "Scalp Massage",
        price: 15,
        durationMinutes: 10,
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      addonsService.linkToService(scopedDb, org.id, user.id, service.id, addOn.id),
    );
    let links = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.serviceAddOnLink.findMany({ where: { serviceId: service.id } }),
    );
    expect(links).toHaveLength(1);

    await withOrgContext(org.id, (scopedDb) =>
      addonsService.unlinkFromService(scopedDb, org.id, user.id, service.id, addOn.id),
    );
    links = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.serviceAddOnLink.findMany({ where: { serviceId: service.id } }),
    );
    expect(links).toHaveLength(0);
  });

  it("linking the same add-on twice is idempotent", async () => {
    const { user, org, service } = await createVerifiedOrgWithService(
      "owner2@test.local",
      "Salon Two",
    );
    const addOn = await withOrgContext(org.id, (scopedDb) =>
      addonsService.createAddOn(scopedDb, org.id, user.id, {
        name: "Scalp Massage",
        price: 15,
        durationMinutes: 10,
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      addonsService.linkToService(scopedDb, org.id, user.id, service.id, addOn.id),
    );
    await withOrgContext(org.id, (scopedDb) =>
      addonsService.linkToService(scopedDb, org.id, user.id, service.id, addOn.id),
    );

    const links = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.serviceAddOnLink.findMany({ where: { serviceId: service.id } }),
    );
    expect(links).toHaveLength(1);
  });

  it("cross-tenant: an org cannot see another org's add-ons", async () => {
    const { user: userA, org: orgA } = await createVerifiedOrgWithService(
      "ownerA@test.local",
      "Org A",
    );
    const { org: orgB } = await createVerifiedOrgWithService("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      addonsService.createAddOn(scopedDb, orgA.id, userA.id, {
        name: "Scalp Massage",
        price: 15,
        durationMinutes: 10,
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.serviceAddOn.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
