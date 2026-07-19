import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as templatesService from "../service";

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

describe("message templates service (phase 13)", () => {
  beforeEach(async () => {
    await db.messageTemplate.deleteMany({});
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

  it("rejects a duplicate template name within the same org", async () => {
    const { user, org } = await createVerifiedOrg("owner1@test.local", "Salon One");
    await withOrgContext(org.id, (scopedDb) =>
      templatesService.createTemplate(scopedDb, org.id, user.id, {
        name: "Follow-up",
        body: "Hi {{name}}!",
      }),
    );
    await expect(
      withOrgContext(org.id, (scopedDb) =>
        templatesService.createTemplate(scopedDb, org.id, user.id, {
          name: "Follow-up",
          body: "Different body",
        }),
      ),
    ).rejects.toThrow(/already exists/i);
  });

  it("cross-tenant: the same template name is allowed in a different org", async () => {
    const { user: userA, org: orgA } = await createVerifiedOrg("ownerA@test.local", "Org A");
    const { user: userB, org: orgB } = await createVerifiedOrg("ownerB@test.local", "Org B");
    await withOrgContext(orgA.id, (scopedDb) =>
      templatesService.createTemplate(scopedDb, orgA.id, userA.id, {
        name: "Follow-up",
        body: "A",
      }),
    );
    const templateB = await withOrgContext(orgB.id, (scopedDb) =>
      templatesService.createTemplate(scopedDb, orgB.id, userB.id, {
        name: "Follow-up",
        body: "B",
      }),
    );
    expect(templateB.name).toBe("Follow-up");

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      templatesService.listTemplates(scopedDb),
    );
    expect(seenFromB).toHaveLength(1);
  });

  it("deletes a template", async () => {
    const { user, org } = await createVerifiedOrg("owner2@test.local", "Salon Two");
    const template = await withOrgContext(org.id, (scopedDb) =>
      templatesService.createTemplate(scopedDb, org.id, user.id, { name: "Temp", body: "Body" }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      templatesService.deleteTemplate(scopedDb, org.id, user.id, template.id),
    );
    const remaining = await withOrgContext(org.id, (scopedDb) =>
      templatesService.listTemplates(scopedDb),
    );
    expect(remaining).toHaveLength(0);
  });
});
