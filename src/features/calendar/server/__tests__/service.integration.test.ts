import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as calendarService from "../service";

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

describe("calendar views service", () => {
  beforeEach(async () => {
    await db.calendarSavedView.deleteMany({});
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

  it("creates and lists a saved view for its own user", async () => {
    const { user, org } = await createVerifiedOrg("owner1@test.local", "Salon One");
    await withOrgContext(org.id, (scopedDb) =>
      calendarService.createCalendarView(scopedDb, org.id, user.id, {
        name: "My week",
        viewMode: "WEEK",
        groupBy: "STAFF",
        filters: { staffIds: ["00000000-0000-7000-8000-000000000000"] },
      }),
    );

    const views = await withOrgContext(org.id, (scopedDb) =>
      calendarService.listCalendarViews(scopedDb, user.id),
    );
    expect(views).toHaveLength(1);
    expect(views[0]!.name).toBe("My week");
    expect(views[0]!.viewMode).toBe("WEEK");
  });

  it("rejects a duplicate view name for the same user", async () => {
    const { user, org } = await createVerifiedOrg("owner2@test.local", "Salon Two");
    await withOrgContext(org.id, (scopedDb) =>
      calendarService.createCalendarView(scopedDb, org.id, user.id, {
        name: "Front desk",
        viewMode: "DAY",
        groupBy: "ROOM",
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        calendarService.createCalendarView(scopedDb, org.id, user.id, {
          name: "Front desk",
          viewMode: "MONTH",
          groupBy: "STAFF",
        }),
      ),
    ).rejects.toThrow(/already have a saved view/i);
  });

  it("only lists views belonging to the requesting user, not org-mates", async () => {
    const { user: owner, org } = await createVerifiedOrg("owner3@test.local", "Salon Three");
    const { user: otherMember } = await createVerifiedOrg("member3@test.local", "Unused Org");

    await withOrgContext(org.id, (scopedDb) =>
      calendarService.createCalendarView(scopedDb, org.id, owner.id, {
        name: "Owner's view",
        viewMode: "DAY",
        groupBy: "STAFF",
      }),
    );

    const seenByOther = await withOrgContext(org.id, (scopedDb) =>
      calendarService.listCalendarViews(scopedDb, otherMember.id),
    );
    expect(seenByOther).toHaveLength(0);
  });

  it("deletes only the requesting user's own view", async () => {
    const { user, org } = await createVerifiedOrg("owner4@test.local", "Salon Four");
    const view = await withOrgContext(org.id, (scopedDb) =>
      calendarService.createCalendarView(scopedDb, org.id, user.id, {
        name: "Temp",
        viewMode: "DAY",
        groupBy: "STAFF",
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      calendarService.deleteCalendarView(scopedDb, org.id, user.id, view.id),
    );
    const remaining = await withOrgContext(org.id, (scopedDb) =>
      calendarService.listCalendarViews(scopedDb, user.id),
    );
    expect(remaining).toHaveLength(0);
  });

  it("rejects deleting a view that belongs to someone else", async () => {
    const { user: owner, org } = await createVerifiedOrg("owner5@test.local", "Salon Five");
    const view = await withOrgContext(org.id, (scopedDb) =>
      calendarService.createCalendarView(scopedDb, org.id, owner.id, {
        name: "Owner's view",
        viewMode: "DAY",
        groupBy: "STAFF",
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        calendarService.deleteCalendarView(
          scopedDb,
          org.id,
          "00000000-0000-7000-8000-000000000001",
          view.id,
        ),
      ),
    ).rejects.toThrow(/not found/i);
  });

  it("cross-tenant: an org cannot see another org's saved views", async () => {
    const { user: userA, org: orgA } = await createVerifiedOrg("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrg("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      calendarService.createCalendarView(scopedDb, orgA.id, userA.id, {
        name: "A's view",
        viewMode: "DAY",
        groupBy: "STAFF",
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.calendarSavedView.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
