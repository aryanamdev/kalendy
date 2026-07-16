import { TRPCError } from "@trpc/server";
import type { TenantScopedClient } from "@/server/db/tenant-scope";
import { recordAudit } from "@/server/audit";
import type { ListAttendanceInput, SetAttendanceStatusInput } from "../schemas";

function todayUtcDate(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

const ATTENDANCE_INCLUDE = {
  staff: { include: { member: { include: { user: true } } } },
} as const;

export async function listAttendance(scopedDb: TenantScopedClient, input: ListAttendanceInput) {
  return scopedDb.attendanceRecord.findMany({
    where: {
      staffId: input.staffId,
      date: {
        gte: new Date(`${input.dateFrom}T00:00:00.000Z`),
        lte: new Date(`${input.dateTo}T00:00:00.000Z`),
      },
    },
    include: ATTENDANCE_INCLUDE,
    orderBy: { date: "desc" },
  });
}

export async function clockIn(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  staffId: string,
) {
  const date = todayUtcDate();
  const existing = await scopedDb.attendanceRecord.findFirst({ where: { staffId, date } });
  if (existing?.clockInAt) {
    throw new TRPCError({ code: "CONFLICT", message: "Already clocked in today." });
  }

  return scopedDb.$transaction(async (tx) => {
    const record = await tx.attendanceRecord.upsert({
      where: { staffId_date: { staffId, date } },
      create: { organizationId, staffId, date, status: "PRESENT", clockInAt: new Date() },
      update: { status: "PRESENT", clockInAt: new Date() },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "attendance.clocked_in",
      entityType: "AttendanceRecord",
      entityId: record.id,
    });
    return record;
  });
}

export async function clockOut(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  staffId: string,
) {
  const date = todayUtcDate();
  const existing = await scopedDb.attendanceRecord.findFirst({ where: { staffId, date } });
  if (!existing?.clockInAt) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "You haven't clocked in today." });
  }
  if (existing.clockOutAt) {
    throw new TRPCError({ code: "CONFLICT", message: "Already clocked out today." });
  }

  return scopedDb.$transaction(async (tx) => {
    const record = await tx.attendanceRecord.update({
      where: { id: existing.id },
      data: { clockOutAt: new Date() },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "attendance.clocked_out",
      entityType: "AttendanceRecord",
      entityId: record.id,
    });
    return record;
  });
}

export async function setAttendanceStatus(
  scopedDb: TenantScopedClient,
  organizationId: string,
  actorUserId: string,
  input: SetAttendanceStatusInput,
) {
  const staff = await scopedDb.staffProfile.findFirst({ where: { id: input.staffId } });
  if (!staff) throw new TRPCError({ code: "NOT_FOUND", message: "Staff profile not found." });

  const date = new Date(`${input.date}T00:00:00.000Z`);

  return scopedDb.$transaction(async (tx) => {
    const record = await tx.attendanceRecord.upsert({
      where: { staffId_date: { staffId: input.staffId, date } },
      create: {
        organizationId,
        staffId: input.staffId,
        date,
        status: input.status,
        notes: input.notes,
      },
      update: { status: input.status, notes: input.notes },
    });
    await recordAudit(tx, {
      organizationId,
      actorUserId,
      action: "attendance.status_set",
      entityType: "AttendanceRecord",
      entityId: record.id,
      after: { status: record.status },
    });
    return record;
  });
}
