import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as servicesService from "../service";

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

describe("services service", () => {
  beforeEach(async () => {
    await db.serviceSkillRequirement.deleteMany({});
    await db.serviceEquipmentRequirement.deleteMany({});
    await db.servicePriceOption.deleteMany({});
    await db.serviceAddOnLink.deleteMany({});
    await db.service.deleteMany({});
    await db.skill.deleteMany({});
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

  it("converts a dollar price to minor units", async () => {
    const { user, org } = await createVerifiedOrg("owner1@test.local", "Salon One");
    const svc = await withOrgContext(org.id, (scopedDb) =>
      servicesService.createService(scopedDb, org.id, user.id, {
        name: "Haircut",
        durationMinutes: 30,
        price: 45.5,
        currency: "USD",
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        requiresRoom: false,
      }),
    );
    expect(svc.priceMinor).toBe(4550);
  });

  it("retires (never deletes) a service", async () => {
    const { user, org } = await createVerifiedOrg("owner2@test.local", "Salon Two");
    const svc = await withOrgContext(org.id, (scopedDb) =>
      servicesService.createService(scopedDb, org.id, user.id, {
        name: "Haircut",
        durationMinutes: 30,
        price: 45,
        currency: "USD",
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        requiresRoom: false,
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      servicesService.retireService(scopedDb, org.id, user.id, svc.id),
    );

    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.service.findFirst({ where: { id: svc.id } }),
    );
    expect(reloaded).not.toBeNull();
    expect(reloaded!.status).toBe("INACTIVE");
  });

  it("rejects a duplicate price option label on the same service", async () => {
    const { user, org } = await createVerifiedOrg("owner3@test.local", "Salon Three");
    const svc = await withOrgContext(org.id, (scopedDb) =>
      servicesService.createService(scopedDb, org.id, user.id, {
        name: "Haircut",
        durationMinutes: 30,
        price: 45,
        currency: "USD",
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        requiresRoom: false,
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      servicesService.addPriceOption(scopedDb, org.id, user.id, {
        serviceId: svc.id,
        label: "Express",
        durationMinutes: 20,
        price: 30,
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        servicesService.addPriceOption(scopedDb, org.id, user.id, {
          serviceId: svc.id,
          label: "Express",
          durationMinutes: 15,
          price: 25,
        }),
      ),
    ).rejects.toThrow(/already exists/i);
  });

  it("replaces skill requirements atomically", async () => {
    const { user, org } = await createVerifiedOrg("owner4@test.local", "Salon Four");
    const svc = await withOrgContext(org.id, (scopedDb) =>
      servicesService.createService(scopedDb, org.id, user.id, {
        name: "Coloring Service",
        durationMinutes: 60,
        price: 100,
        currency: "USD",
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        requiresRoom: false,
      }),
    );
    const [skillA, skillB] = await withOrgContext(org.id, (scopedDb) =>
      Promise.all([
        scopedDb.skill.create({ data: { organizationId: org.id, name: "Coloring" } }),
        scopedDb.skill.create({ data: { organizationId: org.id, name: "Balayage" } }),
      ]),
    );

    await withOrgContext(org.id, (scopedDb) =>
      servicesService.setSkillRequirements(scopedDb, org.id, user.id, {
        serviceId: svc.id,
        skillIds: [skillA.id, skillB.id],
      }),
    );
    let reqs = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.serviceSkillRequirement.findMany({ where: { serviceId: svc.id } }),
    );
    expect(reqs).toHaveLength(2);

    await withOrgContext(org.id, (scopedDb) =>
      servicesService.setSkillRequirements(scopedDb, org.id, user.id, {
        serviceId: svc.id,
        skillIds: [skillA.id],
      }),
    );
    reqs = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.serviceSkillRequirement.findMany({ where: { serviceId: svc.id } }),
    );
    expect(reqs).toHaveLength(1);
    expect(reqs[0]!.skillId).toBe(skillA.id);
  });

  it("cross-tenant: an org cannot see another org's services", async () => {
    const { user: userA, org: orgA } = await createVerifiedOrg("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrg("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      servicesService.createService(scopedDb, orgA.id, userA.id, {
        name: "Haircut",
        durationMinutes: 30,
        price: 45,
        currency: "USD",
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        requiresRoom: false,
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) => scopedDb.service.findMany({}));
    expect(seenFromB).toHaveLength(0);
  });
});
