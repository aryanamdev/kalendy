import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/server/db/client";
import { withOrgContext } from "@/server/db/org-context";
import { freshMeta } from "@/server/db/__tests__/test-meta";
import * as authService from "@/features/auth/server/service";
import * as orgService from "@/features/organizations/server/service";
import * as locationsService from "@/features/locations/server/service";
import * as resourcesService from "../service";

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

describe("resources service", () => {
  beforeEach(async () => {
    await db.chair.deleteMany({});
    await db.room.deleteMany({});
    await db.equipment.deleteMany({});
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

  it("rejects a duplicate room name at the same location", async () => {
    const { user, org, location } = await createVerifiedOrgWithLocation(
      "owner1@test.local",
      "Salon One",
    );
    await withOrgContext(org.id, (scopedDb) =>
      resourcesService.createRoom(scopedDb, org.id, user.id, {
        locationId: location.id,
        name: "Room A",
        capacity: 1,
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        resourcesService.createRoom(scopedDb, org.id, user.id, {
          locationId: location.id,
          name: "Room A",
          capacity: 2,
        }),
      ),
    ).rejects.toThrow(/already exists/i);
  });

  it("detaches chairs (rather than deleting them) when their room is deleted", async () => {
    const { user, org, location } = await createVerifiedOrgWithLocation(
      "owner2@test.local",
      "Salon Two",
    );
    const room = await withOrgContext(org.id, (scopedDb) =>
      resourcesService.createRoom(scopedDb, org.id, user.id, {
        locationId: location.id,
        name: "Room A",
        capacity: 1,
      }),
    );
    const chair = await withOrgContext(org.id, (scopedDb) =>
      resourcesService.createChair(scopedDb, org.id, user.id, {
        locationId: location.id,
        roomId: room.id,
        name: "Chair 1",
      }),
    );

    await withOrgContext(org.id, (scopedDb) =>
      resourcesService.deleteRoom(scopedDb, org.id, user.id, room.id),
    );

    const reloadedChair = await withOrgContext(org.id, (scopedDb) =>
      scopedDb.chair.findFirst({ where: { id: chair.id } }),
    );
    expect(reloadedChair!.roomId).toBeNull();
    expect(reloadedChair!.deletedAt).toBeNull();
  });

  it("rejects creating a chair in a room that belongs to a different location", async () => {
    const { user, org, location } = await createVerifiedOrgWithLocation(
      "owner3@test.local",
      "Salon Three",
    );
    const otherLocation = await withOrgContext(org.id, (scopedDb) =>
      locationsService.createLocation(scopedDb, org.id, user.id, org.timezone, {
        name: "Other",
      }),
    );
    const roomAtOtherLocation = await withOrgContext(org.id, (scopedDb) =>
      resourcesService.createRoom(scopedDb, org.id, user.id, {
        locationId: otherLocation.id,
        name: "Room X",
        capacity: 1,
      }),
    );

    await expect(
      withOrgContext(org.id, (scopedDb) =>
        resourcesService.createChair(scopedDb, org.id, user.id, {
          locationId: location.id,
          roomId: roomAtOtherLocation.id,
          name: "Chair 1",
        }),
      ),
    ).rejects.toThrow(/not found/i);
  });

  it("cross-tenant: an org cannot see or create resources at another org's location", async () => {
    const { location: locationA } = await createVerifiedOrgWithLocation(
      "ownerA@test.local",
      "Org A",
    );
    const { user: userB, org: orgB } = await createVerifiedOrgWithLocation(
      "ownerB@test.local",
      "Org B",
    );

    const seenFromB = await withOrgContext(orgB.id, (scopedDb) =>
      scopedDb.room.findMany({ where: { locationId: locationA.id } }),
    );
    expect(seenFromB).toHaveLength(0);

    // Org B's caller cannot even create a room "at" org A's location — the FK exists, but
    // assertLocationInOrg's tenant-scoped lookup returns not-found under B's RLS context.
    await expect(
      withOrgContext(orgB.id, (scopedDb) =>
        resourcesService.createRoom(scopedDb, orgB.id, userB.id, {
          locationId: locationA.id,
          name: "Hijack Room",
          capacity: 1,
        }),
      ),
    ).rejects.toThrow(/not found/i);
  });
});
