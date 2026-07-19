import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as servicesService from "@/features/services/server/service";
import * as membershipsService from "../service";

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

describe("memberships service", () => {
  beforeEach(async () => {
    await db.membershipPlanBenefit.deleteMany({});
    await db.membershipPlan.deleteMany({});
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

  it("converts a discount percentage to basis points and creates benefits", async () => {
    const { user, org, service } = await createVerifiedOrgWithService(
      "owner1@test.local",
      "Salon One",
    );

    const plan = await withOrgContext(org.id, (scopedDb) =>
      membershipsService.createMembershipPlan(scopedDb, org.id, user.id, {
        name: "Gold",
        price: 99,
        billingCycle: "MONTHLY",
        discountPercent: 12.5,
        benefits: [{ serviceId: service.id, creditsPerPeriod: 2 }],
      }),
    );
    expect(plan.discountBps).toBe(1250);

    const benefits = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.membershipPlanBenefit.findMany({ where: { membershipPlanId: plan.id } }),
    );
    expect(benefits).toHaveLength(1);
    expect(benefits[0]!.creditsPerPeriod).toBe(2);
  });

  it("replaces benefits atomically on update", async () => {
    const { user, org, service } = await createVerifiedOrgWithService(
      "owner2@test.local",
      "Salon Two",
    );
    const plan = await withOrgContext(org.id, (scopedDb) =>
      membershipsService.createMembershipPlan(scopedDb, org.id, user.id, {
        name: "Gold",
        price: 99,
        billingCycle: "MONTHLY",
        discountPercent: 0,
        benefits: [{ serviceId: service.id, creditsPerPeriod: 1 }],
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      membershipsService.updateMembershipPlan(scopedDb, org.id, user.id, {
        membershipPlanId: plan.id,
        benefits: [],
      }),
    );

    const benefits = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.membershipPlanBenefit.findMany({ where: { membershipPlanId: plan.id } }),
    );
    expect(benefits).toHaveLength(0);
  });

  it("cross-tenant: an org cannot see another org's membership plans", async () => {
    const { user: userA, org: orgA } = await createVerifiedOrgWithService(
      "ownerA@test.local",
      "Org A",
    );
    const { org: orgB } = await createVerifiedOrgWithService("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      membershipsService.createMembershipPlan(scopedDb, orgA.id, userA.id, {
        name: "Gold",
        price: 99,
        billingCycle: "MONTHLY",
        discountPercent: 0,
        benefits: [],
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.membershipPlan.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
