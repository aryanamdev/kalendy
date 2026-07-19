import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as locationsService from "@/features/locations/server/service";
import * as staffService from "@/features/staff/server/service";
import * as schedulingService from "@/features/scheduling/server/service";
import * as servicesService from "@/features/services/server/service";
import * as customersService from "@/features/customers/server/service";
import * as waitlistService from "../service";

const OPEN_ALL_WEEK = Array.from({ length: 7 }, (_, dayOfWeek) => ({
  dayOfWeek,
  isClosed: false,
  openTime: "09:00",
  closeTime: "17:00",
}));

const STAFF_WORKING_ALL_WEEK = Array.from({ length: 7 }, (_, dayOfWeek) => ({
  dayOfWeek,
  isOff: false,
  startTime: "09:00",
  endTime: "17:00",
}));

async function createFixture(email: string, orgName: string) {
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

  return withOrgContext(org.id, async (scopedDb) => {
    const ownerMember = await scopedDb.organizationMember.findFirstOrThrow({
      where: { userId: verifiedUser.id },
    });
    const staff = await staffService.createStaff(scopedDb, org.id, verifiedUser.id, {
      memberId: ownerMember.id,
      employmentType: "FULL_TIME",
    });
    const location = await locationsService.createLocation(
      scopedDb,
      org.id,
      verifiedUser.id,
      org.timezone,
      { name: "Main" },
    );
    await locationsService.updateWorkingHours(scopedDb, org.id, verifiedUser.id, {
      locationId: location.id,
      hours: OPEN_ALL_WEEK,
    });
    await schedulingService.updateStaffWorkingHours(scopedDb, org.id, verifiedUser.id, {
      staffId: staff.id,
      locationId: location.id,
      hours: STAFF_WORKING_ALL_WEEK,
    });
    const service = await servicesService.createService(scopedDb, org.id, verifiedUser.id, {
      name: "Haircut",
      durationMinutes: 30,
      price: 45,
      currency: "USD",
      bufferBeforeMinutes: 0,
      bufferAfterMinutes: 0,
      requiresRoom: false,
    });
    const customer = await customersService.createCustomer(scopedDb, org.id, verifiedUser.id, {
      name: "Jane Doe",
      tags: [],
    });

    return { user: verifiedUser, org, staff, location, service, customer };
  });
}

const TEST_DATE = "2026-08-19";

describe("waitlist service", () => {
  beforeEach(async () => {
    await db.waitlistEntry.deleteMany({});
    await db.appointmentServiceAddOn.deleteMany({});
    await db.appointmentService.deleteMany({});
    await db.appointment.deleteMany({});
    await db.customer.deleteMany({});
    await db.service.deleteMany({});
    await db.staffWorkingHour.deleteMany({});
    await db.shift.deleteMany({});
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

  it("adds a waitlist entry", async () => {
    const { user, org, service, customer, location } = await createFixture(
      "owner1@test.local",
      "Salon One",
    );
    const entry = await withOrgContext(org.id, (scopedDb) =>
      waitlistService.addWaitlistEntry(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        serviceId: service.id,
      }),
    );
    expect(entry.status).toBe("WAITING");
  });

  it("promotes a waitlist entry into a real, conflict-checked appointment", async () => {
    const { user, org, staff, service, customer, location } = await createFixture(
      "owner2@test.local",
      "Salon Two",
    );
    const entry = await withOrgContext(org.id, (scopedDb) =>
      waitlistService.addWaitlistEntry(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        serviceId: service.id,
        staffId: staff.id,
      }),
    );

    const appointment = await withOrgContext(org.id, (scopedDb) =>
      waitlistService.promoteWaitlistEntry(scopedDb, org.id, user.id, {
        waitlistEntryId: entry.id,
        staffId: staff.id,
        startAt: `${TEST_DATE}T10:00:00.000Z`,
      }),
    );
    expect(appointment.waitlistEntryId).toBe(entry.id);

    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.waitlistEntry.findFirst({ where: { id: entry.id } }),
    );
    expect(reloaded!.status).toBe("BOOKED");
  });

  it("removes a waitlist entry", async () => {
    const { user, org, service, customer, location } = await createFixture(
      "owner3@test.local",
      "Salon Three",
    );
    const entry = await withOrgContext(org.id, (scopedDb) =>
      waitlistService.addWaitlistEntry(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        serviceId: service.id,
      }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      waitlistService.removeWaitlistEntry(scopedDb, org.id, user.id, entry.id),
    );
    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.waitlistEntry.findFirst({ where: { id: entry.id } }),
    );
    expect(reloaded!.status).toBe("CANCELLED");
  });

  it("cross-tenant: an org cannot see another org's waitlist", async () => {
    const fixtureA = await createFixture("ownerA@test.local", "Org A");
    const { org: orgB } = await createFixture("ownerB@test.local", "Org B");

    await withOrgContext(fixtureA.org.id, (scopedDb) =>
      waitlistService.addWaitlistEntry(scopedDb, fixtureA.org.id, fixtureA.user.id, {
        locationId: fixtureA.location.id,
        customerId: fixtureA.customer.id,
        serviceId: fixtureA.service.id,
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.waitlistEntry.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);
  });
});
