import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as giftCardsService from "../service";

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

describe("gift cards service", () => {
  beforeEach(async () => {
    await db.giftCardProduct.deleteMany({});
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

  it("converts a dollar value to minor units", async () => {
    const { user, org } = await createVerifiedOrg("owner1@test.local", "Salon One");
    const product = await withOrgContext(org.id, (scopedDb) =>
      giftCardsService.createGiftCardProduct(scopedDb, org.id, user.id, {
        name: "$50 Gift Card",
        value: 50,
      }),
    );
    expect(product.valueMinor).toBe(5000);
  });

  it("rejects a duplicate gift card name within the same org", async () => {
    const { user, org } = await createVerifiedOrg("owner2@test.local", "Salon Two");
    await withOrgContext(org.id, (scopedDb) =>
      giftCardsService.createGiftCardProduct(scopedDb, org.id, user.id, {
        name: "$50 Gift Card",
        value: 50,
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        giftCardsService.createGiftCardProduct(scopedDb, org.id, user.id, {
          name: "$50 Gift Card",
          value: 50,
        }),
      ),
    ).rejects.toThrow(/already exists/i);
  });

  it("cross-tenant: an org cannot see another org's gift card products", async () => {
    const { user: userA, org: orgA } = await createVerifiedOrg("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrg("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      giftCardsService.createGiftCardProduct(scopedDb, orgA.id, userA.id, {
        name: "$50 Gift Card",
        value: 50,
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.giftCardProduct.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
