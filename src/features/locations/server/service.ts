import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { slugify } from "@/lib/slug";
import type {
  CreateLocationInput,
  UpdateLocationInput,
  UpdateWorkingHoursInput,
  AddHolidayInput,
} from "../schemas";

async function uniqueSlugFor(scopedDb: TenantScopedClient, name: string): Promise<string> {
  const base = slugify(name);
  let candidate = base;
  let suffix = 2;
  while (await scopedDb.location.findFirst({ where: { slug: candidate }, select: { id: true } })) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

export async function listLocations(scopedDb: TenantScopedClient) {
  return scopedDb.location.findMany({
    where: { deletedAt: null },
    include: {
      _count: { select: { holidays: true, rooms: true, chairs: true, equipment: true } },
    },
    orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
  });
}

export async function getLocation(scopedDb: TenantScopedClient, locationId: string) {
  const location = await scopedDb.location.findFirst({
    where: { id: locationId, deletedAt: null },
    include: {
      workingHours: { orderBy: { dayOfWeek: "asc" } },
      holidays: { orderBy: { date: "asc" } },
    },
  });
  if (!location) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Location not found." });
  }
  return location;
}

/**
 * Verifies a locationId belongs to the caller's org before another model's row is written
 * against it — tenant-scope.ts's app-layer extension and RLS both guarantee a *lookup* of this
 * id can never return a different org's row, but a raw FK reference (Room.locationId etc.) would
 * otherwise happily point at a real row that belongs to someone else. Called by the resources/tax
 * feature services, not just locations' own mutations.
 */
export async function assertLocationInOrg(
  scopedDb: TenantScopedClient,
  locationId: string,
): Promise<void> {
  const location = await scopedDb.location.findFirst({
    where: { id: locationId, deletedAt: null },
    select: { id: true },
  });
  if (!location) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Location not found." });
  }
}

const DEFAULT_HOURS = Array.from({ length: 7 }, (_, dayOfWeek) => {
  const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;
  return {
    dayOfWeek,
    isClosed: isWeekend,
    openTime: isWeekend ? null : "09:00",
    closeTime: isWeekend ? null : "18:00",
  };
});

export async function createLocation(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  orgTimezone: string,
  input: CreateLocationInput,
) {
  const slug = await uniqueSlugFor(scopedDb, input.name);
  const existingCount = await scopedDb.location.count({ where: { deletedAt: null } });

  return scopedDb.$transaction(async (tx) => {
    const created = await tx.location.create({
      data: {
        organizationId,
        name: input.name,
        slug,
        timezone: input.timezone ?? orgTimezone,
        address1: input.address1,
        address2: input.address2,
        city: input.city,
        state: input.state,
        postalCode: input.postalCode,
        country: input.country,
        phone: input.phone,
        email: input.email,
        // First location for an org is always primary, regardless of client input — an org is
        // never left with zero primary locations (phase-2-business-setup.md §4.2).
        isPrimary: existingCount === 0,
      },
    });

    await tx.workingHour.createMany({
      data: DEFAULT_HOURS.map((h) => ({ organizationId, locationId: created.id, ...h })),
    });

    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "location.created",
      entityType: "Location",
      entityId: created.id,
      after: { name: created.name, slug: created.slug },
    });

    return created;
  });
}

export async function updateLocation(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateLocationInput,
) {
  const before = await scopedDb.location.findFirst({
    where: { id: input.locationId, deletedAt: null },
  });
  if (!before) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Location not found." });
  }

  const slug =
    input.name && input.name !== before.name
      ? await uniqueSlugFor(scopedDb, input.name)
      : undefined;

  return scopedDb.$transaction(async (tx) => {
    const location = await tx.location.update({
      where: { id: input.locationId },
      data: {
        name: input.name,
        slug,
        status: input.status,
        timezone: input.timezone,
        address1: input.address1,
        address2: input.address2,
        city: input.city,
        state: input.state,
        postalCode: input.postalCode,
        country: input.country,
        phone: input.phone,
        email: input.email,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "location.updated",
      entityType: "Location",
      entityId: location.id,
      before: { name: before.name, status: before.status },
      after: { name: location.name, status: location.status },
    });
    return location;
  });
}

export async function setPrimaryLocation(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  locationId: string,
) {
  const target = await scopedDb.location.findFirst({ where: { id: locationId, deletedAt: null } });
  if (!target) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Location not found." });
  }
  if (target.isPrimary) return;

  await scopedDb.$transaction(async (tx) => {
    await tx.location.updateMany({ where: { isPrimary: true }, data: { isPrimary: false } });
    await tx.location.update({ where: { id: locationId }, data: { isPrimary: true } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "location.set_primary",
      entityType: "Location",
      entityId: locationId,
    });
  });
}

export async function deleteLocation(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  locationId: string,
) {
  const location = await scopedDb.location.findFirst({
    where: { id: locationId, deletedAt: null },
  });
  if (!location) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Location not found." });
  }
  if (location.isPrimary) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Set another location as primary before deleting this one.",
    });
  }
  const activeCount = await scopedDb.location.count({ where: { deletedAt: null } });
  if (activeCount <= 1) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "An organization must have at least one location.",
    });
  }

  await scopedDb.$transaction(async (tx) => {
    const now = new Date();
    await tx.location.update({
      where: { id: locationId },
      data: { deletedAt: now, status: "INACTIVE" },
    });
    // Physical resources close with their location — cascaded in the same transaction rather
    // than left dangling as "active" rows under a deleted location.
    await tx.room.updateMany({
      where: { locationId },
      data: { deletedAt: now, status: "INACTIVE" },
    });
    await tx.chair.updateMany({
      where: { locationId },
      data: { deletedAt: now, status: "INACTIVE" },
    });
    await tx.equipment.updateMany({
      where: { locationId },
      data: { deletedAt: now, status: "INACTIVE" },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "location.deleted",
      entityType: "Location",
      entityId: locationId,
      before: { name: location.name },
    });
  });
}

export async function updateWorkingHours(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateWorkingHoursInput,
) {
  await assertLocationInOrg(scopedDb, input.locationId);

  await scopedDb.$transaction(async (tx) => {
    // Replace all 7 rows atomically — a week schedule is one coherent unit, not 7 independent
    // PATCHes (phase-2-business-setup.md §4.2).
    await tx.workingHour.deleteMany({ where: { locationId: input.locationId } });
    await tx.workingHour.createMany({
      data: input.hours.map((h) => ({
        organizationId,
        locationId: input.locationId,
        dayOfWeek: h.dayOfWeek,
        isClosed: h.isClosed,
        openTime: h.isClosed ? null : (h.openTime ?? null),
        closeTime: h.isClosed ? null : (h.closeTime ?? null),
      })),
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "working_hours.updated",
      entityType: "Location",
      entityId: input.locationId,
    });
  });

  return scopedDb.workingHour.findMany({
    where: { locationId: input.locationId },
    orderBy: { dayOfWeek: "asc" },
  });
}

export async function addHoliday(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: AddHolidayInput,
) {
  await assertLocationInOrg(scopedDb, input.locationId);

  const date = new Date(`${input.date}T00:00:00.000Z`);
  const existing = await scopedDb.holiday.findFirst({
    where: { locationId: input.locationId, date },
  });
  if (existing) {
    throw new TRPCError({ code: "CONFLICT", message: "A holiday is already set for this date." });
  }

  return scopedDb.$transaction(async (tx) => {
    const created = await tx.holiday.create({
      data: {
        organizationId,
        locationId: input.locationId,
        name: input.name,
        date,
        isRecurringAnnually: input.isRecurringAnnually,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "holiday.added",
      entityType: "Holiday",
      entityId: created.id,
      after: { name: created.name, date: input.date },
    });
    return created;
  });
}

export async function removeHoliday(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  holidayId: string,
) {
  const holiday = await scopedDb.holiday.findFirst({ where: { id: holidayId } });
  if (!holiday) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Holiday not found." });
  }

  await scopedDb.$transaction(async (tx) => {
    await tx.holiday.delete({ where: { id: holidayId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "holiday.removed",
      entityType: "Holiday",
      entityId: holidayId,
      before: { name: holiday.name },
    });
  });
}
