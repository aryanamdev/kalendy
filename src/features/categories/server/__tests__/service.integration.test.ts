import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as categoriesService from "../service";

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

describe("categories service", () => {
  beforeEach(async () => {
    await db.service.deleteMany({});
    await db.serviceCategory.deleteMany({});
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

  it("blocks deleting a category with services assigned", async () => {
    const { user, org } = await createVerifiedOrg("owner1@test.local", "Salon One");
    const category = await withOrgContext(org.id, (scopedDb) =>
      categoriesService.createCategory(scopedDb, org.id, user.id, { name: "Hair", sortOrder: 0 }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      scopedDb.service.create({
        data: {
          organizationId: org.id,
          categoryId: category.id,
          name: "Haircut",
          durationMinutes: 30,
          priceMinor: 5000,
        },
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        categoriesService.deleteCategory(scopedDb, org.id, user.id, category.id),
      ),
    ).rejects.toThrow(/retire every service/i);
  });

  it("cross-tenant: the same category name is allowed in a different org", async () => {
    const { user: userA, org: orgA } = await createVerifiedOrg("ownerA@test.local", "Org A");
    const { user: userB, org: orgB } = await createVerifiedOrg("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      categoriesService.createCategory(scopedDb, orgA.id, userA.id, { name: "Hair", sortOrder: 0 }),
    );
    const categoryB = await withOrgContext(orgB.id, (scopedDb) =>
      categoriesService.createCategory(scopedDb, orgB.id, userB.id, { name: "Hair", sortOrder: 0 }),
    );
    expect(categoryB.name).toBe("Hair");

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.serviceCategory.findMany({}),
    );
    expect(seenFromB).toHaveLength(1);
  });
});
