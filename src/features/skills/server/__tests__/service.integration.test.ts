import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as skillsService from "../service";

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

describe("skills service", () => {
  beforeEach(async () => {
    await db.staffSkill.deleteMany({});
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

  it("rejects a duplicate skill name within the same org", async () => {
    const { user, org } = await createVerifiedOrg("owner1@test.local", "Salon One");
    await withOrgContext(org.id, (scopedDb) =>
      skillsService.createSkill(scopedDb, org.id, user.id, { name: "Coloring" }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        skillsService.createSkill(scopedDb, org.id, user.id, { name: "Coloring" }),
      ),
    ).rejects.toThrow(/already exists/i);
  });

  it("cross-tenant: the same skill name is allowed in a different org", async () => {
    const { user: userA, org: orgA } = await createVerifiedOrg("ownerA@test.local", "Org A");
    const { user: userB, org: orgB } = await createVerifiedOrg("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      skillsService.createSkill(scopedDb, orgA.id, userA.id, { name: "Coloring" }),
    );
    const skillB = await withOrgContext(orgB.id, (scopedDb) =>
      skillsService.createSkill(scopedDb, orgB.id, userB.id, { name: "Coloring" }),
    );
    expect(skillB.name).toBe("Coloring");

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) => scopedDb.skill.findMany({}));
    expect(seenFromB).toHaveLength(1);
  });
});
