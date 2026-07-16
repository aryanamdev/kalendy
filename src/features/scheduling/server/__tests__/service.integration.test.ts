import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as locationsService from "@/features/locations/server/service";
import * as staffService from "@/features/staff/server/service";
import * as schedulingService from "../service";

async function createVerifiedOrgWithStaffAndLocation(email: string, orgName: string) {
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
  const location = await withOrgContext(org.id, (scopedDb) =>
    locationsService.createLocation(scopedDb, org.id, verifiedUser.id, org.timezone, {
      name: "Main",
    }),
  );
  return { user: verifiedUser, org, staff, location };
}

describe("scheduling service", () => {
  beforeEach(async () => {
    await db.shift.deleteMany({});
    await db.staffWorkingHour.deleteMany({});
    await db.staffProfile.deleteMany({});
    await db.workingHour.deleteMany({});
    await db.location.deleteMany({});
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

  it("replaces all 7 staff working-hour rows atomically", async () => {
    const { user, org, staff, location } = await createVerifiedOrgWithStaffAndLocation(
      "owner1@test.local",
      "Salon One",
    );

    const hours = Array.from({ length: 7 }, (_, dayOfWeek) => ({
      dayOfWeek,
      isOff: dayOfWeek === 0,
      startTime: dayOfWeek === 0 ? undefined : "10:00",
      endTime: dayOfWeek === 0 ? undefined : "19:00",
    }));

    await withOrgContext(org.id, (scopedDb) =>
      schedulingService.updateStaffWorkingHours(scopedDb, org.id, user.id, {
        staffId: staff.id,
        locationId: location.id,
        hours,
      }),
    );

    const rows = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.staffWorkingHour.findMany({ where: { staffId: staff.id, locationId: location.id } }),
    );
    expect(rows).toHaveLength(7);
    expect(rows.find((r) => r.dayOfWeek === 0)!.isOff).toBe(true);
    expect(rows.find((r) => r.dayOfWeek === 1)!.startTime).toBe("10:00");
  });

  it("rejects a second shift for the same staff member on the same date", async () => {
    const { user, org, staff, location } = await createVerifiedOrgWithStaffAndLocation(
      "owner2@test.local",
      "Salon Two",
    );

    await withOrgContext(org.id, (scopedDb) =>
      schedulingService.createShift(scopedDb, org.id, user.id, {
        staffId: staff.id,
        locationId: location.id,
        date: "2026-08-10",
        startTime: "09:00",
        endTime: "17:00",
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        schedulingService.createShift(scopedDb, org.id, user.id, {
          staffId: staff.id,
          locationId: location.id,
          date: "2026-08-10",
          startTime: "12:00",
          endTime: "20:00",
        }),
      ),
    ).rejects.toThrow(/already has a shift/i);
  });

  it("lists shifts within a date range", async () => {
    const { user, org, staff, location } = await createVerifiedOrgWithStaffAndLocation(
      "owner3@test.local",
      "Salon Three",
    );
    await withOrgContext(org.id, (scopedDb) =>
      schedulingService.createShift(scopedDb, org.id, user.id, {
        staffId: staff.id,
        locationId: location.id,
        date: "2026-08-10",
        startTime: "09:00",
        endTime: "17:00",
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      schedulingService.createShift(scopedDb, org.id, user.id, {
        staffId: staff.id,
        locationId: location.id,
        date: "2026-09-10",
        startTime: "09:00",
        endTime: "17:00",
      }),
    );

    const shifts = await withOrgContext(org.id, (scopedDb) =>
      schedulingService.listShifts(scopedDb, {
        dateFrom: "2026-08-01",
        dateTo: "2026-08-31",
      }),
    );
    expect(shifts).toHaveLength(1);
  });

  it("cross-tenant: an org cannot see another org's shifts", async () => {
    const {
      user: userA,
      org: orgA,
      staff: staffA,
      location: locationA,
    } = await createVerifiedOrgWithStaffAndLocation("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrgWithStaffAndLocation("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      schedulingService.createShift(scopedDb, orgA.id, userA.id, {
        staffId: staffA.id,
        locationId: locationA.id,
        date: "2026-08-10",
        startTime: "09:00",
        endTime: "17:00",
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) => scopedDb.shift.findMany({}));
    expect(seenFromB).toHaveLength(0);
  });
});
