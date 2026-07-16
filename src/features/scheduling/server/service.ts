import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import { assertLocationInOrg } from "@/features/locations/server/service";
import type {
  UpdateStaffWorkingHoursInput,
  ListShiftsInput,
  CreateShiftInput,
  UpdateShiftInput,
} from "../schemas";

async function assertStaffInOrg(scopedDb: TenantScopedClient, staffId: string): Promise<void> {
  const staff = await scopedDb.staffProfile.findFirst({
    where: { id: staffId },
    select: { id: true },
  });
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });
}

export async function getStaffWorkingHours(
  scopedDb: TenantScopedClient,
  staffId: string,
  locationId: string,
) {
  await assertStaffInOrg(scopedDb, staffId);
  return scopedDb.staffWorkingHour.findMany({
    where: { staffId, locationId },
    orderBy: { dayOfWeek: "asc" },
  });
}

export async function updateStaffWorkingHours(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateStaffWorkingHoursInput,
) {
  await assertStaffInOrg(scopedDb, input.staffId);
  await assertLocationInOrg(scopedDb, input.locationId);

  await scopedDb.$transaction(async (tx) => {
    await tx.staffWorkingHour.deleteMany({
      where: { staffId: input.staffId, locationId: input.locationId },
    });
    await tx.staffWorkingHour.createMany({
      data: input.hours.map((h) => ({
        organizationId,
        staffId: input.staffId,
        locationId: input.locationId,
        dayOfWeek: h.dayOfWeek,
        isOff: h.isOff,
        startTime: h.isOff ? null : (h.startTime ?? null),
        endTime: h.isOff ? null : (h.endTime ?? null),
        breakStart: h.isOff ? null : (h.breakStart ?? null),
        breakEnd: h.isOff ? null : (h.breakEnd ?? null),
      })),
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "working_hours.updated",
      entityType: "StaffProfile",
      entityId: input.staffId,
      metadata: { locationId: input.locationId },
    });
  });

  return scopedDb.staffWorkingHour.findMany({
    where: { staffId: input.staffId, locationId: input.locationId },
    orderBy: { dayOfWeek: "asc" },
  });
}

export async function listShifts(scopedDb: TenantScopedClient, input: ListShiftsInput) {
  return scopedDb.shift.findMany({
    where: {
      staffId: input.staffId,
      locationId: input.locationId,
      date: {
        gte: new Date(`${input.dateFrom}T00:00:00.000Z`),
        lte: new Date(`${input.dateTo}T00:00:00.000Z`),
      },
    },
    include: { staff: { include: { member: { include: { user: true } } } }, location: true },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
  });
}

export async function createShift(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: CreateShiftInput,
) {
  await assertStaffInOrg(scopedDb, input.staffId);
  await assertLocationInOrg(scopedDb, input.locationId);

  const date = new Date(`${input.date}T00:00:00.000Z`);
  const existing = await scopedDb.shift.findFirst({ where: { staffId: input.staffId, date } });
  if (existing) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "This staff member already has a shift on this date.",
    });
  }

  return scopedDb.$transaction(async (tx) => {
    const shift = await tx.shift.create({
      data: {
        organizationId,
        staffId: input.staffId,
        locationId: input.locationId,
        date,
        startTime: input.startTime,
        endTime: input.endTime,
        breakStart: input.breakStart,
        breakEnd: input.breakEnd,
        notes: input.notes,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "shift.created",
      entityType: "Shift",
      entityId: shift.id,
      after: { staffId: input.staffId, date: input.date },
    });
    return shift;
  });
}

export async function updateShift(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: UpdateShiftInput,
) {
  const before = await scopedDb.shift.findFirst({ where: { id: input.shiftId } });
  if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Shift not found." });

  return scopedDb.$transaction(async (tx) => {
    const shift = await tx.shift.update({
      where: { id: input.shiftId },
      data: {
        startTime: input.startTime,
        endTime: input.endTime,
        breakStart: input.breakStart,
        breakEnd: input.breakEnd,
        status: input.status,
        notes: input.notes,
      },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "shift.updated",
      entityType: "Shift",
      entityId: shift.id,
      before: { status: before.status },
      after: { status: shift.status },
    });
    return shift;
  });
}

export async function deleteShift(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  shiftId: string,
) {
  const shift = await scopedDb.shift.findFirst({ where: { id: shiftId } });
  if (!shift) throw new TRPCError({ code: "NOT_FOUND", message: "Shift not found." });

  await scopedDb.$transaction(async (tx) => {
    await tx.shift.delete({ where: { id: shiftId } });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "shift.deleted",
      entityType: "Shift",
      entityId: shiftId,
    });
  });
}
