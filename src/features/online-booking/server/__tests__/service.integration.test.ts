import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as locationsService from "@/features/locations/server/service";
import * as onlineBookingService from "../service";

async function createVerifiedOrgWithLocation(email: string, orgName: string) {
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
  const location = await withOrgContext(org.id, (scopedDb) =>
    locationsService.createLocation(scopedDb, org.id, verifiedUser.id, org.timezone, {
      name: "Main",
    }),
  );
  return { user: verifiedUser, org, location };
}

describe("online booking service", () => {
  beforeEach(async () => {
    await db.onlineBookingSetting.deleteMany({});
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

  it("returns an in-memory default (disabled) before any row is saved", async () => {
    const { org, location } = await createVerifiedOrgWithLocation("owner1@test.local", "Salon One");

    const settings = await withOrgContext(org.id, (scopedDb) =>
      onlineBookingService.getOnlineBookingSettings(scopedDb, location.id),
    );

    expect(settings.id).toBeNull();
    expect(settings.isEnabled).toBe(false);
    expect(settings.bookingWindowDays).toBe(30);
  });

  it("persists settings on update and returns them on subsequent gets", async () => {
    const { user, org, location } = await createVerifiedOrgWithLocation(
      "owner2@test.local",
      "Salon Two",
    );

    await withOrgContext(org.id, (scopedDb) =>
      onlineBookingService.updateOnlineBookingSettings(scopedDb, org.id, user.id, {
        locationId: location.id,
        isEnabled: true,
        widgetSlug: "salon-two",
        bookingWindowDays: 14,
        minNoticeMinutes: 30,
        cancellationWindowHours: 12,
        requireDeposit: true,
      }),
    );

    const settings = await withOrgContext(org.id, (scopedDb) =>
      onlineBookingService.getOnlineBookingSettings(scopedDb, location.id),
    );
    expect(settings.id).not.toBeNull();
    expect(settings.isEnabled).toBe(true);
    expect(settings.widgetSlug).toBe("salon-two");
    expect(settings.bookingWindowDays).toBe(14);
  });

  it("rejects a widgetSlug that's already taken by another organization", async () => {
    const {
      user: userA,
      org: orgA,
      location: locationA,
    } = await createVerifiedOrgWithLocation("ownerA@test.local", "Org A");
    const {
      user: userB,
      org: orgB,
      location: locationB,
    } = await createVerifiedOrgWithLocation("ownerB@test.local", "Org B");

    await withOrgContext(orgA.id, (scopedDb) =>
      onlineBookingService.updateOnlineBookingSettings(scopedDb, orgA.id, userA.id, {
        locationId: locationA.id,
        isEnabled: true,
        widgetSlug: "taken-slug",
        bookingWindowDays: 30,
        minNoticeMinutes: 60,
        cancellationWindowHours: 24,
        requireDeposit: false,
      }),
    );

    await expect(
      withOrgContext(orgB.id, (scopedDb) =>
        onlineBookingService.updateOnlineBookingSettings(scopedDb, orgB.id, userB.id, {
          locationId: locationB.id,
          isEnabled: true,
          widgetSlug: "taken-slug",
          bookingWindowDays: 30,
          minNoticeMinutes: 60,
          cancellationWindowHours: 24,
          requireDeposit: false,
        }),
      ),
    ).rejects.toThrow(/already taken/i);
  });

  it("cross-tenant: an org cannot configure online booking for another org's location", async () => {
    const { org: orgA, location: locationA } = await createVerifiedOrgWithLocation(
      "ownerC@test.local",
      "Org C",
    );
    const { user: userB, org: orgB } = await createVerifiedOrgWithLocation(
      "ownerD@test.local",
      "Org D",
    );
    void orgA;

    await expect(
      withOrgContext(orgB.id, (scopedDb) =>
        onlineBookingService.updateOnlineBookingSettings(scopedDb, orgB.id, userB.id, {
          locationId: locationA.id,
          isEnabled: true,
          widgetSlug: "hijack-slug",
          bookingWindowDays: 30,
          minNoticeMinutes: 60,
          cancellationWindowHours: 24,
          requireDeposit: false,
        }),
      ),
    ).rejects.toThrow(/not found/i);
  });
});
