import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as staffService from "@/features/staff/server/service";
import * as performanceService from "../service";

async function createVerifiedOrgWithStaff(email: string, orgName: string) {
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
  const ownerMember = await withOrgContext(org.id, (scopedDb) =>
    scopedDb.organizationMember.findFirstOrThrow({ where: { userId: verifiedUser.id } }),
  );
  const staff = await withOrgContext(org.id, (scopedDb) =>
    staffService.createStaff(scopedDb, org.id, verifiedUser.id, {
      memberId: ownerMember.id,
      employmentType: "FULL_TIME",
    }),
  );
  return { user: verifiedUser, org, staff };
}

describe("performance service", () => {
  beforeEach(async () => {
    await db.performanceReview.deleteMany({});
    await db.staffTarget.deleteMany({});
    await db.staffProfile.deleteMany({});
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

  it("converts a REVENUE target to minor units, leaves BOOKINGS as a raw count", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff("owner1@test.local", "Salon One");

    const revenueTarget = await withOrgContext(org.id, (scopedDb) =>
      performanceService.setTarget(scopedDb, org.id, user.id, {
        staffId: staff.id,
        metric: "REVENUE",
        periodStart: "2026-01-01",
        periodEnd: "2026-01-31",
        targetValue: 5000,
      }),
    );
    expect(revenueTarget.targetValue).toBe(500_000);

    const bookingsTarget = await withOrgContext(org.id, (scopedDb) =>
      performanceService.setTarget(scopedDb, org.id, user.id, {
        staffId: staff.id,
        metric: "BOOKINGS",
        periodStart: "2026-01-01",
        periodEnd: "2026-01-31",
        targetValue: 40,
      }),
    );
    expect(bookingsTarget.targetValue).toBe(40);
  });

  it("allows multiple reviews for overlapping periods", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff("owner2@test.local", "Salon Two");

    await withOrgContext(org.id, (scopedDb) =>
      performanceService.addReview(scopedDb, org.id, user.id, {
        staffId: staff.id,
        periodStart: "2026-01-01",
        periodEnd: "2026-03-31",
        rating: 4,
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      performanceService.addReview(scopedDb, org.id, user.id, {
        staffId: staff.id,
        periodStart: "2026-02-01",
        periodEnd: "2026-02-15",
        rating: 5,
      }),
    );

    const reviews = await withOrgContext(org.id, (scopedDb) =>
      performanceService.listReviews(scopedDb, staff.id),
    );
    expect(reviews).toHaveLength(2);
  });

  it("cross-tenant: an org cannot see another org's targets", async () => {
    const {
      user: userA,
      org: orgA,
      staff: staffA,
    } = await createVerifiedOrgWithStaff("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrgWithStaff("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      performanceService.setTarget(scopedDb, orgA.id, userA.id, {
        staffId: staffA.id,
        metric: "REVENUE",
        periodStart: "2026-01-01",
        periodEnd: "2026-01-31",
        targetValue: 1000,
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.staffTarget.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
