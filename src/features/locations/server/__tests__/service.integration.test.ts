import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as locationsService from "../service";

async function createVerifiedOrg(email: string, orgName: string) {
  const { user, session } = await authService.registerUser(
    { name: "Owner", email, password: "correct-horse-battery-93!" },
    freshMeta(),
  );
  await db.user.update({ where: { id: user.id }, data: { emailVerified: new Date() } });
  const verifiedUser = { ...user, emailVerified: new Date() };
  const org = await orgService.createOrganization(verifiedUser, session.sessionToken, {
    name: orgName,
    timezone: "America/New_York",
    defaultCurrency: "USD",
  });
  return { user: verifiedUser, org };
}

describe("locations service", () => {
  beforeEach(async () => {
    await db.onlineBookingSetting.deleteMany({});
    await db.holiday.deleteMany({});
    await db.workingHour.deleteMany({});
    await db.chair.deleteMany({});
    await db.room.deleteMany({});
    await db.equipment.deleteMany({});
    await db.taxRate.deleteMany({});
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

  it("makes the first location primary and seeds a default Mon-Fri 9-5 schedule", async () => {
    const { user, org } = await createVerifiedOrg("owner1@test.local", "Salon One");

    const location = await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, {
        name: "Main Street",
      }),
    );

    expect(location.isPrimary).toBe(true);
    expect(location.timezone).toBe(org.timezone);

    const hours = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.workingHour.findMany({
        where: { locationId: location.id },
        orderBy: { dayOfWeek: "asc" },
      }),
    );
    expect(hours).toHaveLength(7);
    const sunday = hours.find((h) => h.dayOfWeek === 0)!;
    const monday = hours.find((h) => h.dayOfWeek === 1)!;
    expect(sunday.isClosed).toBe(true);
    expect(monday.isClosed).toBe(false);
    expect(monday.openTime).toBe("09:00");
    expect(monday.closeTime).toBe("18:00");
  });

  it("does not make a second location primary automatically", async () => {
    const { user, org } = await createVerifiedOrg("owner2@test.local", "Salon Two");
    await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, { name: "First" }),
    );
    const second = await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, {
        name: "Second",
      }),
    );

    expect(second.isPrimary).toBe(false);
  });

  it("setPrimaryLocation flips the previous primary off atomically", async () => {
    const { user, org } = await createVerifiedOrg("owner3@test.local", "Salon Three");
    const first = await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, { name: "First" }),
    );
    const second = await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, {
        name: "Second",
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      locationsService.setPrimaryLocation(scopedDb, org.id, user.id, second.id),
    );

    const locations = await withOrgContext(org.id, (scopedDb) => scopedDb.location.findMany({}));
    const byId = new Map(locations.map((l) => [l.id, l]));
    expect(byId.get(first.id)!.isPrimary).toBe(false);
    expect(byId.get(second.id)!.isPrimary).toBe(true);
  });

  it("blocks deleting the primary location", async () => {
    const { user, org } = await createVerifiedOrg("owner4@test.local", "Salon Four");
    const first = await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, { name: "First" }),
    );
    await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, {
        name: "Second",
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        locationsService.deleteLocation(scopedDb, org.id, user.id, first.id),
      ),
    ).rejects.toThrow(/primary/i);
  });

  it("blocks deleting an organization's only location", async () => {
    const { user, org } = await createVerifiedOrg("owner5@test.local", "Salon Five");
    const only = await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, { name: "Only" }),
    );
    // The sole location is always primary (invariant enforced at creation), so the "primary"
    // rejection would otherwise fire first — directly clear the flag to isolate the "an org needs
    // at least one location" guard as its own defense-in-depth check.
    await withOrgContext(org.id, (scopedDb) =>
      scopedDb.location.update({ where: { id: only.id }, data: { isPrimary: false } }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        locationsService.deleteLocation(scopedDb, org.id, user.id, only.id),
      ),
    ).rejects.toThrow(/at least one location/i);
  });

  it("cascades a location delete to soft-delete its rooms, chairs, and equipment", async () => {
    const { user, org } = await createVerifiedOrg("owner6@test.local", "Salon Six");
    const primary = await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, {
        name: "Primary",
      }),
    );
    const secondary = await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, {
        name: "Secondary",
      }),
    );
    const room = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.room.create({
        data: { organizationId: org.id, locationId: secondary.id, name: "Room A" },
      }),
    );
    void primary;

    await withOrgContext(org.id, (scopedDb) =>
      locationsService.deleteLocation(scopedDb, org.id, user.id, secondary.id),
    );

    const reloadedRoom = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.room.findFirst({ where: { id: room.id } }),
    );
    expect(reloadedRoom!.status).toBe("INACTIVE");
    expect(reloadedRoom!.deletedAt).not.toBeNull();
  });

  it("replaces all 7 working-hour rows atomically", async () => {
    const { user, org } = await createVerifiedOrg("owner7@test.local", "Salon Seven");
    const location = await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, {
        name: "Main",
      }),
    );

    const newHours = Array.from({ length: 7 }, (_, dayOfWeek) => ({
      dayOfWeek,
      isClosed: false,
      openTime: "10:00",
      closeTime: "20:00",
    }));

    await withOrgContext(org.id, (scopedDb) =>
      locationsService.updateWorkingHours(scopedDb, org.id, user.id, {
        locationId: location.id,
        hours: newHours,
      }),
    );

    const hours = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.workingHour.findMany({ where: { locationId: location.id } }),
    );
    expect(hours).toHaveLength(7);
    expect(hours.every((h) => h.openTime === "10:00" && h.closeTime === "20:00")).toBe(true);
  });

  it("rejects a second holiday on the same date for the same location", async () => {
    const { user, org } = await createVerifiedOrg("owner8@test.local", "Salon Eight");
    const location = await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, {
        name: "Main",
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      locationsService.addHoliday(scopedDb, org.id, user.id, {
        locationId: location.id,
        name: "Christmas",
        date: "2026-12-25",
        isRecurringAnnually: true,
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        locationsService.addHoliday(scopedDb, org.id, user.id, {
          locationId: location.id,
          name: "Another holiday",
          date: "2026-12-25",
          isRecurringAnnually: false,
        }),
      ),
    ).rejects.toThrow(/already set/i);
  });

  it("cross-tenant: an org cannot see or delete another org's locations", async () => {
    const { user: userA, org: orgA } = await createVerifiedOrg("ownerA@test.local", "Org A");
    const { org: orgB } = await createVerifiedOrg("ownerB@test.local", "Org B");

    const locationA = await withOrgContext(orgA.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, orgA.id, userA.id, orgA.timezone, {
        name: "A's Location",
      }),
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) => scopedDb.location.findMany({}));
    expect(seenFromB).toHaveLength(0);

    await expect(
      withOrgContext(orgB.id, (scopedDb) =>
        scopedDb.location.findUniqueOrThrow({ where: { id: locationA.id } }),
      ),
    ).rejects.toThrow();

    // Independent RLS assertion via raw SQL under org B's session context.
    const rows = await db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SELECT set_config('app.current_org_id', '${orgB.id}', true)`);
      return tx.$queryRawUnsafe<{ id: string }[]>(`SELECT id FROM "Location"`);
    });
    expect(rows).toHaveLength(0);
  });
});
