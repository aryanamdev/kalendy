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
import * as appointmentsService from "../service";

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

// A Wednesday, safely in the future — all 7 weekdays are open in this fixture, so any date works.
const TEST_DATE = "2026-08-19";

describe("appointments service", () => {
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

  it("computes availability within working hours with no existing bookings", async () => {
    const { org, location, service } = await createFixture("owner1@test.local", "Salon One");
    const availability = await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.getAvailability(scopedDb, {
        locationId: location.id,
        serviceId: service.id,
        date: TEST_DATE,
      }),
    );
    expect(availability).toHaveLength(1);
    expect(availability[0]!.slots.length).toBeGreaterThan(0);
    expect(availability[0]!.slots[0]!.start).toBe("09:00");
  });

  it("creates an appointment with a snapshotted price and duration", async () => {
    const { user, org, staff, location, service, customer } = await createFixture(
      "owner2@test.local",
      "Salon Two",
    );
    const appointment = await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.createAppointment(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        source: "STAFF_BOOKED",
        services: [
          {
            serviceId: service.id,
            staffId: staff.id,
            startAt: `${TEST_DATE}T10:00:00.000Z`,
            addOnIds: [],
          },
        ],
      }),
    );
    expect(Array.isArray(appointment)).toBe(false);
    const single = appointment as Exclude<typeof appointment, unknown[]>;
    expect(single.status).toBe("SCHEDULED");
    expect(single.services).toHaveLength(1);
    expect(single.services[0]!.priceMinor).toBe(4500);
    expect(single.services[0]!.durationMinutes).toBe(30);
  });

  it("rejects a second booking that overlaps the same staff member's time (EXCLUDE constraint)", async () => {
    const { user, org, staff, location, service, customer } = await createFixture(
      "owner3@test.local",
      "Salon Three",
    );
    await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.createAppointment(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        source: "STAFF_BOOKED",
        services: [
          {
            serviceId: service.id,
            staffId: staff.id,
            startAt: `${TEST_DATE}T10:00:00.000Z`,
            addOnIds: [],
          },
        ],
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        appointmentsService.createAppointment(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          source: "STAFF_BOOKED",
          services: [
            {
              serviceId: service.id,
              staffId: staff.id,
              startAt: `${TEST_DATE}T10:15:00.000Z`, // overlaps the 10:00-10:30 booking
              addOnIds: [],
            },
          ],
        }),
      ),
    ).rejects.toThrow(/no longer available/i);
  });

  it("allows rebooking a slot after the original appointment is cancelled", async () => {
    const { user, org, staff, location, service, customer } = await createFixture(
      "owner4@test.local",
      "Salon Four",
    );
    const first = await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.createAppointment(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        source: "STAFF_BOOKED",
        services: [
          {
            serviceId: service.id,
            staffId: staff.id,
            startAt: `${TEST_DATE}T10:00:00.000Z`,
            addOnIds: [],
          },
        ],
      }),
    );
    const firstId = (first as { id: string }).id;

    await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.cancelAppointment(scopedDb, org.id, user.id, null, "any", {
        appointmentId: firstId,
      }),
    );

    const second = await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.createAppointment(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        source: "STAFF_BOOKED",
        services: [
          {
            serviceId: service.id,
            staffId: staff.id,
            startAt: `${TEST_DATE}T10:00:00.000Z`,
            addOnIds: [],
          },
        ],
      }),
    );
    expect((second as { status: string }).status).toBe("SCHEDULED");
  });

  it("reschedules an appointment by shifting its time", async () => {
    const { user, org, staff, location, service, customer } = await createFixture(
      "owner5@test.local",
      "Salon Five",
    );
    const appointment = await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.createAppointment(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        source: "STAFF_BOOKED",
        services: [
          {
            serviceId: service.id,
            staffId: staff.id,
            startAt: `${TEST_DATE}T10:00:00.000Z`,
            addOnIds: [],
          },
        ],
      }),
    );
    const id = (appointment as { id: string }).id;

    const rescheduled = await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.rescheduleAppointment(scopedDb, org.id, user.id, {
        appointmentId: id,
        newStartAt: `${TEST_DATE}T13:00:00.000Z`,
      }),
    );
    expect(rescheduled.startAt.toISOString()).toContain("13:00:00");
    expect(rescheduled.services[0]!.startAt.toISOString()).toContain("13:00:00");
  });

  it("checks an appointment in and out", async () => {
    const { user, org, staff, location, service, customer } = await createFixture(
      "owner6@test.local",
      "Salon Six",
    );
    const appointment = await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.createAppointment(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        source: "STAFF_BOOKED",
        services: [
          {
            serviceId: service.id,
            staffId: staff.id,
            startAt: `${TEST_DATE}T10:00:00.000Z`,
            addOnIds: [],
          },
        ],
      }),
    );
    const id = (appointment as { id: string }).id;

    const checkedIn = await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.checkIn(scopedDb, org.id, user.id, id),
    );
    expect(checkedIn.status).toBe("CHECKED_IN");
    expect(checkedIn.checkedInAt).not.toBeNull();

    const checkedOut = await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.checkOut(scopedDb, org.id, user.id, id),
    );
    expect(checkedOut.status).toBe("COMPLETED");
    expect(checkedOut.checkedOutAt).not.toBeNull();
  });

  it("creates a recurring series and cancels it as a group", async () => {
    const { user, org, staff, location, service, customer } = await createFixture(
      "owner7@test.local",
      "Salon Seven",
    );
    const created = await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.createAppointment(scopedDb, org.id, user.id, {
        locationId: location.id,
        customerId: customer.id,
        source: "STAFF_BOOKED",
        services: [
          {
            serviceId: service.id,
            staffId: staff.id,
            startAt: `${TEST_DATE}T10:00:00.000Z`,
            addOnIds: [],
          },
        ],
        recurrence: { frequency: "WEEKLY", count: 3 },
      }),
    );
    const appointments = created as Array<{ id: string; recurrenceGroupId: string | null }>;
    expect(appointments).toHaveLength(3);
    const groupId = appointments[0]!.recurrenceGroupId!;
    expect(appointments.every((a) => a.recurrenceGroupId === groupId)).toBe(true);

    const result = await withOrgContext(org.id, (scopedDb) =>
      appointmentsService.cancelSeries(scopedDb, org.id, user.id, { recurrenceGroupId: groupId }),
    );
    expect(result.count).toBe(3);

    const reloaded = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.appointment.findMany({ where: { recurrenceGroupId: groupId } }),
    );
    expect(reloaded.every((a) => a.status === "CANCELLED")).toBe(true);
  });

  it("cross-tenant: an org cannot see another org's appointments", async () => {
    const fixtureA = await createFixture("ownerA@test.local", "Org A");
    const { org: orgB } = await createFixture("ownerB@test.local", "Org B");

    await withOrgContext(fixtureA.org.id, (scopedDb) =>
      appointmentsService.createAppointment(scopedDb, fixtureA.org.id, fixtureA.user.id, {
        locationId: fixtureA.location.id,
        customerId: fixtureA.customer.id,
        source: "STAFF_BOOKED",
        services: [
          {
            serviceId: fixtureA.service.id,
            staffId: fixtureA.staff.id,
            startAt: `${TEST_DATE}T10:00:00.000Z`,
            addOnIds: [],
          },
        ],
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.appointment.findMany({}),
    );
    expect(seenFromB).toHaveLength(0);
  });

  describe("calendar engine (phase 7)", () => {
    it("listRange filters by date range and staff", async () => {
      const { user, org, staff, location, service, customer } = await createFixture(
        "owner8@test.local",
        "Salon Eight",
      );
      await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.createAppointment(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          source: "STAFF_BOOKED",
          services: [
            {
              serviceId: service.id,
              staffId: staff.id,
              startAt: `${TEST_DATE}T10:00:00.000Z`,
              addOnIds: [],
            },
          ],
        }),
      );

      const inRange = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.listRange(scopedDb, {
          locationId: location.id,
          from: TEST_DATE,
          to: TEST_DATE,
        }),
      );
      expect(inRange).toHaveLength(1);

      const outOfRange = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.listRange(scopedDb, {
          locationId: location.id,
          from: "2026-08-20",
          to: "2026-08-21",
        }),
      );
      expect(outOfRange).toHaveLength(0);

      const wrongStaff = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.listRange(scopedDb, {
          locationId: location.id,
          from: TEST_DATE,
          to: TEST_DATE,
          staffIds: ["00000000-0000-7000-8000-000000000000"],
        }),
      );
      expect(wrongStaff).toHaveLength(0);
    });

    it("moveService reassigns time and staff, preserving duration", async () => {
      const { user, org, staff, location, service, customer } = await createFixture(
        "owner9@test.local",
        "Salon Nine",
      );
      const appointment = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.createAppointment(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          source: "STAFF_BOOKED",
          services: [
            {
              serviceId: service.id,
              staffId: staff.id,
              startAt: `${TEST_DATE}T10:00:00.000Z`,
              addOnIds: [],
            },
          ],
        }),
      );
      const appointmentServiceId = (appointment as { services: { id: string }[] }).services[0]!.id;

      const moved = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.moveService(scopedDb, org.id, user.id, {
          appointmentServiceId,
          startAt: `${TEST_DATE}T13:00:00.000Z`,
        }),
      );
      expect(moved.startAt.toISOString()).toContain("13:00:00");
      expect(moved.endAt.toISOString()).toContain("13:30:00");
      expect(moved.staffId).toBe(staff.id);

      const parent = await withOrgContext(org.id, (scopedDb) =>
        scopedDb.appointment.findFirstOrThrow({ where: { id: moved.appointmentId } }),
      );
      expect(parent.startAt.toISOString()).toContain("13:00:00");
    });

    it("moveService rejects a drop onto an already-booked slot (EXCLUDE constraint)", async () => {
      const { user, org, staff, location, service, customer } = await createFixture(
        "owner10@test.local",
        "Salon Ten",
      );
      const first = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.createAppointment(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          source: "STAFF_BOOKED",
          services: [
            {
              serviceId: service.id,
              staffId: staff.id,
              startAt: `${TEST_DATE}T10:00:00.000Z`,
              addOnIds: [],
            },
          ],
        }),
      );
      const second = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.createAppointment(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          source: "STAFF_BOOKED",
          services: [
            {
              serviceId: service.id,
              staffId: staff.id,
              startAt: `${TEST_DATE}T13:00:00.000Z`,
              addOnIds: [],
            },
          ],
        }),
      );
      void first;
      const secondServiceId = (second as { services: { id: string }[] }).services[0]!.id;

      await expect(
        withOrgContext(org.id, (scopedDb) =>
          appointmentsService.moveService(scopedDb, org.id, user.id, {
            appointmentServiceId: secondServiceId,
            startAt: `${TEST_DATE}T10:15:00.000Z`, // overlaps the first booking
          }),
        ),
      ).rejects.toThrow(/no longer available/i);
    });

    it("resizeService changes duration and rejects below the 5-minute floor", async () => {
      const { user, org, staff, location, service, customer } = await createFixture(
        "owner11@test.local",
        "Salon Eleven",
      );
      const appointment = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.createAppointment(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          source: "STAFF_BOOKED",
          services: [
            {
              serviceId: service.id,
              staffId: staff.id,
              startAt: `${TEST_DATE}T10:00:00.000Z`,
              addOnIds: [],
            },
          ],
        }),
      );
      const appointmentServiceId = (appointment as { services: { id: string }[] }).services[0]!.id;

      const resized = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.resizeService(scopedDb, org.id, user.id, {
          appointmentServiceId,
          endAt: `${TEST_DATE}T11:00:00.000Z`,
        }),
      );
      expect(resized.durationMinutes).toBe(60);

      await expect(
        withOrgContext(org.id, (scopedDb) =>
          appointmentsService.resizeService(scopedDb, org.id, user.id, {
            appointmentServiceId,
            endAt: `${TEST_DATE}T10:02:00.000Z`,
          }),
        ),
      ).rejects.toThrow(/minimum duration/i);
    });

    it("bulkCancel cancels multiple appointments in one call", async () => {
      const { user, org, staff, location, service, customer } = await createFixture(
        "owner12@test.local",
        "Salon Twelve",
      );
      const a = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.createAppointment(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          source: "STAFF_BOOKED",
          services: [
            {
              serviceId: service.id,
              staffId: staff.id,
              startAt: `${TEST_DATE}T10:00:00.000Z`,
              addOnIds: [],
            },
          ],
        }),
      );
      const b = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.createAppointment(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          source: "STAFF_BOOKED",
          services: [
            {
              serviceId: service.id,
              staffId: staff.id,
              startAt: `${TEST_DATE}T13:00:00.000Z`,
              addOnIds: [],
            },
          ],
        }),
      );
      const ids = [(a as { id: string }).id, (b as { id: string }).id];

      const result = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.bulkCancel(scopedDb, org.id, user.id, { appointmentIds: ids }),
      );
      expect(result.count).toBe(2);

      const reloaded = await withOrgContext(org.id, (scopedDb) =>
        scopedDb.appointment.findMany({ where: { id: { in: ids } } }),
      );
      expect(reloaded.every((appt) => appt.status === "CANCELLED")).toBe(true);
    });

    it("occupancy computes booked-vs-available staff-minute ratio for the day", async () => {
      const { user, org, staff, location, service, customer } = await createFixture(
        "owner13@test.local",
        "Salon Thirteen",
      );
      await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.createAppointment(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          source: "STAFF_BOOKED",
          services: [
            {
              serviceId: service.id,
              staffId: staff.id,
              startAt: `${TEST_DATE}T10:00:00.000Z`,
              addOnIds: [],
            },
          ],
        }),
      );

      const [day] = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.occupancy(scopedDb, {
          locationId: location.id,
          from: TEST_DATE,
          to: TEST_DATE,
        }),
      );
      // Staff works 09:00-17:00 (480 min); one 30-min booking → 30/480.
      expect(day!.availableMinutes).toBe(480);
      expect(day!.bookedMinutes).toBe(30);
      expect(day!.ratio).toBeCloseTo(30 / 480, 5);
    });

    it("revenueSummary sums non-cancelled service prices and excludes cancelled ones", async () => {
      const { user, org, staff, location, service, customer } = await createFixture(
        "owner14@test.local",
        "Salon Fourteen",
      );
      const appointment = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.createAppointment(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          source: "STAFF_BOOKED",
          services: [
            {
              serviceId: service.id,
              staffId: staff.id,
              startAt: `${TEST_DATE}T10:00:00.000Z`,
              addOnIds: [],
            },
          ],
        }),
      );
      const cancelled = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.createAppointment(scopedDb, org.id, user.id, {
          locationId: location.id,
          customerId: customer.id,
          source: "STAFF_BOOKED",
          services: [
            {
              serviceId: service.id,
              staffId: staff.id,
              startAt: `${TEST_DATE}T13:00:00.000Z`,
              addOnIds: [],
            },
          ],
        }),
      );
      await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.cancelAppointment(scopedDb, org.id, user.id, null, "any", {
          appointmentId: (cancelled as { id: string }).id,
        }),
      );
      void appointment;

      const summary = await withOrgContext(org.id, (scopedDb) =>
        appointmentsService.revenueSummary(scopedDb, {
          locationId: location.id,
          from: TEST_DATE,
          to: TEST_DATE,
        }),
      );
      expect(summary.revenueMinor).toBe(4500);
      expect(summary.appointmentServiceCount).toBe(1);
    });
  });
});
