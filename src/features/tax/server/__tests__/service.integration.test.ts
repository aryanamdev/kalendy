import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as taxService from "../service";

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

describe("tax service", () => {
  beforeEach(async () => {
    await db.taxRate.deleteMany({});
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

  it("converts a percentage to basis points", async () => {
    const { user, org } = await createVerifiedOrg("owner1@test.local", "Salon One");
    const rate = await withOrgContext(org.id, (scopedDb) =>
      taxService.createTaxRate(scopedDb, org.id, user.id, {
        name: "Sales Tax",
        ratePercent: 8.25,
        isDefault: false,
      }),
    );
    expect(rate.rateBps).toBe(825);
  });

  it("setting a new default rate unsets the previous default", async () => {
    const { user, org } = await createVerifiedOrg("owner2@test.local", "Salon Two");
    const first = await withOrgContext(org.id, (scopedDb) =>
      taxService.createTaxRate(scopedDb, org.id, user.id, {
        name: "First",
        ratePercent: 5,
        isDefault: true,
      }),
    );
    const second = await withOrgContext(org.id, (scopedDb) =>
      taxService.createTaxRate(scopedDb, org.id, user.id, {
        name: "Second",
        ratePercent: 10,
        isDefault: true,
      }),
    );

    const rates = await withOrgContext(org.id, (scopedDb) => scopedDb.taxRate.findMany({}));
    const byId = new Map(rates.map((r) => [r.id, r]));
    expect(byId.get(first.id)!.isDefault).toBe(false);
    expect(byId.get(second.id)!.isDefault).toBe(true);
  });

  it("blocks deleting the default tax rate", async () => {
    const { user, org } = await createVerifiedOrg("owner3@test.local", "Salon Three");
    const rate = await withOrgContext(org.id, (scopedDb) =>
      taxService.createTaxRate(scopedDb, org.id, user.id, {
        name: "Only Rate",
        ratePercent: 7,
        isDefault: true,
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        taxService.deleteTaxRate(scopedDb, org.id, user.id, rate.id),
      ),
    ).rejects.toThrow(/default/i);
  });

  it("blocks unsetting the only default rate via update", async () => {
    const { user, org } = await createVerifiedOrg("owner4@test.local", "Salon Four");
    const rate = await withOrgContext(org.id, (scopedDb) =>
      taxService.createTaxRate(scopedDb, org.id, user.id, {
        name: "Only Rate",
        ratePercent: 7,
        isDefault: true,
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        taxService.updateTaxRate(scopedDb, org.id, user.id, {
          taxRateId: rate.id,
          isDefault: false,
        }),
      ),
    ).rejects.toThrow(/different rate as default/i);
  });

  it("cross-tenant: an org cannot see another org's tax rates", async () => {
    const { user: userA, org: orgA } = await createVerifiedOrg("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrg("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      taxService.createTaxRate(scopedDb, orgA.id, userA.id, {
        name: "A's Tax",
        ratePercent: 8,
        isDefault: true,
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) => scopedDb.taxRate.findMany({}));
    expect(seenFromB).toHaveLength(0);
  });
});
