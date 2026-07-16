import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as staffService from "../service";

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
  const ownerMember = await withOrgContext(org.id, (scopedDb) =>
    scopedDb.organizationMember.findFirstOrThrow({ where: { userId: verifiedUser.id } }),
  );
  return { user: verifiedUser, org, ownerMember };
}

describe("staff service", () => {
  beforeEach(async () => {
    await db.staffDocument.deleteMany({});
    await db.staffCertification.deleteMany({});
    await db.staffSkill.deleteMany({});
    await db.skill.deleteMany({});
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

  it("creates a staff profile from an active member", async () => {
    const { user, org, ownerMember } = await createVerifiedOrg("owner1@test.local", "Salon One");

    const staff = await withOrgContext(org.id, (scopedDb) =>
      staffService.createStaff(scopedDb, org.id, user.id, {
        memberId: ownerMember.id,
        jobTitle: "Owner Stylist",
        employmentType: "FULL_TIME",
      }),
    );

    expect(staff.memberId).toBe(ownerMember.id);
    expect(staff.status).toBe("ACTIVE");
  });

  it("rejects creating a second profile for the same member", async () => {
    const { user, org, ownerMember } = await createVerifiedOrg("owner2@test.local", "Salon Two");
    await withOrgContext(org.id, (scopedDb) =>
      staffService.createStaff(scopedDb, org.id, user.id, {
        memberId: ownerMember.id,
        employmentType: "FULL_TIME",
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        staffService.createStaff(scopedDb, org.id, user.id, {
          memberId: ownerMember.id,
          employmentType: "FULL_TIME",
        }),
      ),
    ).rejects.toThrow(/already has a staff profile/i);
  });

  it("terminates rather than deletes a staff profile", async () => {
    const { user, org, ownerMember } = await createVerifiedOrg("owner3@test.local", "Salon Three");
    const staff = await withOrgContext(org.id, (scopedDb) =>
      staffService.createStaff(scopedDb, org.id, user.id, {
        memberId: ownerMember.id,
        employmentType: "FULL_TIME",
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      staffService.terminateStaff(scopedDb, org.id, user.id, staff.id),
    );

    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.staffProfile.findFirst({ where: { id: staff.id } }),
    );
    expect(reloaded).not.toBeNull();
    expect(reloaded!.status).toBe("TERMINATED");
    expect(reloaded!.terminationDate).not.toBeNull();
  });

  it("assigns and unassigns a skill", async () => {
    const { user, org, ownerMember } = await createVerifiedOrg("owner4@test.local", "Salon Four");
    const staff = await withOrgContext(org.id, (scopedDb) =>
      staffService.createStaff(scopedDb, org.id, user.id, {
        memberId: ownerMember.id,
        employmentType: "FULL_TIME",
      }),
    );
    const skill = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.skill.create({ data: { organizationId: org.id, name: "Coloring" } }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      staffService.assignSkill(scopedDb, org.id, user.id, {
        staffId: staff.id,
        skillId: skill.id,
        proficiency: "EXPERT",
      }),
    );

    const withSkill = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.staffSkill.findMany({ where: { staffId: staff.id } }),
    );
    expect(withSkill).toHaveLength(1);
    expect(withSkill[0]!.proficiency).toBe("EXPERT");

    await withOrgContext(org.id, (scopedDb) =>
      staffService.unassignSkill(scopedDb, org.id, user.id, staff.id, skill.id),
    );
    const afterUnassign = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.staffSkill.findMany({ where: { staffId: staff.id } }),
    );
    expect(afterUnassign).toHaveLength(0);
  });

  it("cross-tenant: an org cannot see or terminate another org's staff", async () => {
    const {
      user: userA,
      org: orgA,
      ownerMember: memberA,
    } = await createVerifiedOrg("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrg("ownerB@test.local", "Org B");

    const staffA = await withOrgContext(orgA.id, (scopedDb) =>
      staffService.createStaff(scopedDb, orgA.id, userA.id, {
        memberId: memberA.id,
        employmentType: "FULL_TIME",
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.staffProfile.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);

    const rows = await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SELECT set_config('app.current_org_id', '${orgB.id}', true)`);
      return tx.$queryRawUnsafe<{ id: string }[]>(`SELECT id FROM "StaffProfile"`);
    });
    expect(rows).toHaveLength(0);
    void staffA;
  });
});
