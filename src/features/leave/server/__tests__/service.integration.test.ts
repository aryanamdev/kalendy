import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as staffService from "@/features/staff/server/service";
import * as leaveService from "../service";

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

describe("leave service", () => {
  beforeEach(async () => {
    await db.leaveRequest.deleteMany({});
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

  it("requests, then approves, a leave request", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff("owner1@test.local", "Salon One");

    const request = await withOrgContext(org.id, (scopedDb) =>
      leaveService.requestLeave(scopedDb, org.id, user.id, staff.id, {
        type: "VACATION",
        startDate: "2026-08-01",
        endDate: "2026-08-03",
      }),
    );
    expect(request.status).toBe("PENDING");

    await withOrgContext(org.id, (scopedDb) =>
      leaveService.approveLeave(scopedDb, org.id, user.id, request.id),
    );

    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.leaveRequest.findFirst({ where: { id: request.id } }),
    );
    expect(reloaded!.status).toBe("APPROVED");
    expect(reloaded!.reviewedByUserId).toBe(user.id);
  });

  it("rejects approving an already-approved request", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff("owner2@test.local", "Salon Two");
    const request = await withOrgContext(org.id, (scopedDb) =>
      leaveService.requestLeave(scopedDb, org.id, user.id, staff.id, {
        type: "SICK",
        startDate: "2026-08-01",
        endDate: "2026-08-01",
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      leaveService.approveLeave(scopedDb, org.id, user.id, request.id),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        leaveService.approveLeave(scopedDb, org.id, user.id, request.id),
      ),
    ).rejects.toThrow(/cannot move/i);
  });

  it("only lets the requester cancel their own leave request", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff(
      "owner3@test.local",
      "Salon Three",
    );
    const request = await withOrgContext(org.id, (scopedDb) =>
      leaveService.requestLeave(scopedDb, org.id, user.id, staff.id, {
        type: "UNPAID",
        startDate: "2026-08-01",
        endDate: "2026-08-01",
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        leaveService.cancelLeave(scopedDb, org.id, user.id, request.id, "not-the-staff-id"),
      ),
    ).rejects.toThrow(/only cancel your own/i);

    await withOrgContext(org.id, (scopedDb) =>
      leaveService.cancelLeave(scopedDb, org.id, user.id, request.id, staff.id),
    );
    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.leaveRequest.findFirst({ where: { id: request.id } }),
    );
    expect(reloaded!.status).toBe("CANCELLED");
  });

  it("restrictToStaffId scopes list results to one staff member", async () => {
    const { user, org, staff } = await createVerifiedOrgWithStaff(
      "owner4@test.local",
      "Salon Four",
    );
    await withOrgContext(org.id, (scopedDb) =>
      leaveService.requestLeave(scopedDb, org.id, user.id, staff.id, {
        type: "VACATION",
        startDate: "2026-08-01",
        endDate: "2026-08-01",
      }),
    );

    const all = await withOrgContext(org.id, (scopedDb) =>
      leaveService.listLeaveRequests(scopedDb, {}, null),
    );
    expect(all).toHaveLength(1);

    const scoped = await withOrgContext(org.id, (scopedDb) =>
      leaveService.listLeaveRequests(scopedDb, {}, "some-other-staff-id"),
    );
    expect(scoped).toHaveLength(0);
  });

  it("cross-tenant: an org cannot see another org's leave requests", async () => {
    const {
      user: userA,
      org: orgA,
      staff: staffA,
    } = await createVerifiedOrgWithStaff("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrgWithStaff("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      leaveService.requestLeave(scopedDb, orgA.id, userA.id, staffA.id, {
        type: "VACATION",
        startDate: "2026-08-01",
        endDate: "2026-08-01",
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.leaveRequest.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
