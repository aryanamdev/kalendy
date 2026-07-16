import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as staffService from "@/features/staff/server/service";
import * as payrollService from "../service";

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

describe("payroll service", () => {
  beforeEach(async () => {
    await db.staffCommissionRule.deleteMany({});
    await db.staffPayRate.deleteMany({});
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

  it("always inserts a new pay rate rather than updating in place", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff("owner1@test.local", "Salon One");

    await withOrgContext(org.id, (scopedDb) =>
      payrollService.setPayRate(scopedDb, org.id, user.id, {
        staffId: staff.id,
        type: "HOURLY",
        amount: 20,
        currency: "USD",
        effectiveFrom: "2026-01-01",
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      payrollService.setPayRate(scopedDb, org.id, user.id, {
        staffId: staff.id,
        type: "HOURLY",
        amount: 25,
        currency: "USD",
        effectiveFrom: "2026-06-01",
      }),
    );

    const rates = await withOrgContext(org.id, (scopedDb) =>
      payrollService.listPayRates(scopedDb, staff.id),
    );
    expect(rates).toHaveLength(2);
    expect(rates[0]!.amountMinor).toBe(2500); // newest first
    expect(rates[1]!.amountMinor).toBe(2000);
  });

  it("setting a new default commission rule unsets the previous default", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff("owner2@test.local", "Salon Two");

    const first = await withOrgContext(org.id, (scopedDb) =>
      payrollService.createCommissionRule(scopedDb, org.id, user.id, {
        staffId: staff.id,
        name: "First",
        ratePercent: 5,
        isDefault: true,
      }),
    );
    const second = await withOrgContext(org.id, (scopedDb) =>
      payrollService.createCommissionRule(scopedDb, org.id, user.id, {
        staffId: staff.id,
        name: "Second",
        ratePercent: 10,
        isDefault: true,
      }),
    );

    const rules = await withOrgContext(org.id, (scopedDb) =>
      payrollService.listCommissionRules(scopedDb, staff.id),
    );
    const byId = new Map(rules.map((r) => [r.id, r]));
    expect(byId.get(first.id)!.isDefault).toBe(false);
    expect(byId.get(second.id)!.isDefault).toBe(true);
  });

  it("blocks deleting the default commission rule", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff(
      "owner3@test.local",
      "Salon Three",
    );
    const rule = await withOrgContext(org.id, (scopedDb) =>
      payrollService.createCommissionRule(scopedDb, org.id, user.id, {
        staffId: staff.id,
        name: "Only",
        ratePercent: 8,
        isDefault: true,
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        payrollService.deleteCommissionRule(scopedDb, org.id, user.id, rule.id),
      ),
    ).rejects.toThrow(/default/i);
  });

  it("cross-tenant: an org cannot see another org's pay rates", async () => {
    const {
      user: userA,
      org: orgA,
      staff: staffA,
    } = await createVerifiedOrgWithStaff("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrgWithStaff("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      payrollService.setPayRate(scopedDb, orgA.id, userA.id, {
        staffId: staffA.id,
        type: "SALARY",
        amount: 50000,
        currency: "USD",
        effectiveFrom: "2026-01-01",
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.staffPayRate.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
