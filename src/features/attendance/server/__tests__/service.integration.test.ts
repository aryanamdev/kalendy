import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as staffService from "@/features/staff/server/service";
import * as attendanceService from "../service";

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

describe("attendance service", () => {
  beforeEach(async () => {
    await db.attendanceRecord.deleteMany({});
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

  it("clocks in then out, upserting one record for the day", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff("owner1@test.local", "Salon One");

    const clockedIn = await withOrgContext(org.id, (scopedDb) =>
      attendanceService.clockIn(scopedDb, org.id, user.id, staff.id),
    );
    expect(clockedIn.clockInAt).not.toBeNull();
    expect(clockedIn.clockOutAt).toBeNull();

    const clockedOut = await withOrgContext(org.id, (scopedDb) =>
      attendanceService.clockOut(scopedDb, org.id, user.id, staff.id),
    );
    expect(clockedOut.id).toBe(clockedIn.id);
    expect(clockedOut.clockOutAt).not.toBeNull();

    const records = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.attendanceRecord.findMany({ where: { staffId: staff.id } }),
    );
    expect(records).toHaveLength(1);
  });

  it("rejects clocking out before clocking in", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff("owner2@test.local", "Salon Two");

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        attendanceService.clockOut(scopedDb, org.id, user.id, staff.id),
      ),
    ).rejects.toThrow(/haven't clocked in/i);
  });

  it("rejects clocking in twice on the same day", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff(
      "owner3@test.local",
      "Salon Three",
    );
    await withOrgContext(org.id, (scopedDb) =>
      attendanceService.clockIn(scopedDb, org.id, user.id, staff.id),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        attendanceService.clockIn(scopedDb, org.id, user.id, staff.id),
      ),
    ).rejects.toThrow(/already clocked in/i);
  });

  it("a manager's manual status correction upserts the same daily record", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff(
      "owner4@test.local",
      "Salon Four",
    );

    const record = await withOrgContext(org.id, (scopedDb) =>
      attendanceService.setAttendanceStatus(scopedDb, org.id, user.id, {
        staffId: staff.id,
        date: "2026-08-01",
        status: "ABSENT",
        notes: "Called in sick",
      }),
    );
    expect(record.status).toBe("ABSENT");

    const updated = await withOrgContext(org.id, (scopedDb) =>
      attendanceService.setAttendanceStatus(scopedDb, org.id, user.id, {
        staffId: staff.id,
        date: "2026-08-01",
        status: "HALF_DAY",
      }),
    );
    expect(updated.id).toBe(record.id);
    expect(updated.status).toBe("HALF_DAY");
  });

  it("cross-tenant: an org cannot see another org's attendance records", async () => {
    const {
      user: userA,
      org: orgA,
      staff: staffA,
    } = await createVerifiedOrgWithStaff("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrgWithStaff("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      attendanceService.clockIn(scopedDb, orgA.id, userA.id, staffA.id),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.attendanceRecord.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
